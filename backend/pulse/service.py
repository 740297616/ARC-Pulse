"""Read a consistent snapshot of one regional stream per request."""

from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import Select, and_, func, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from pulse.archive import coverage, daily, metrics
from pulse.config import MAJOR, MAPS, MINOR, REGIONS, SOURCES, enabled_regions, source_code
from pulse.models import Acquisition, Event, Member, Publication, Revision
from pulse.publisher import latest
from pulse.query import Page, Problem, instant, invalid, page_for, slug
from pulse.sources import tier

type Document = dict[str, Any]
type Events = Select[tuple[Revision]]


def named(name: str) -> dict[str, str]:
    return {"code": slug(name), "name": name}


def attribution(source: str) -> dict[str, str]:
    return {"code": source, **SOURCES[source]}


def occurrence(rev: Revision) -> Document:
    return {
        "event_id": str(rev.event_id),
        "revision": rev.revision,
        "map": named(rev.map_name),
        "condition": named(rev.condition),
        "tier": rev.tier,
        "starts_at": instant(rev.starts_at),
        "ends_at": instant(rev.ends_at),
        "state": rev.state,
        "recorded_at": instant(rev.recorded_at),
    }


async def conditions(db: AsyncSession) -> list[str]:
    extra = await db.scalars(
        select(Revision.condition)
        .join(Event)
        .where(
            Revision.tier == "unknown",
            Event.source == source_code(),
            Event.region.in_(enabled_regions()),
        )
        .distinct()
    )
    return sorted(MAJOR | MINOR | set(extra))


async def catalog(db: AsyncSession) -> Document:
    regions = enabled_regions()
    checks = await db.execute(
        select(Acquisition.region, func.max(Acquisition.checked_at))
        .where(
            Acquisition.source == source_code(),
            Acquisition.outcome == "accepted",
            Acquisition.region.in_(regions),
        )
        .group_by(Acquisition.region)
    )
    by_region = {key: instant(at) for key, at in checks}
    return {
        "regions": [
            {
                "code": key,
                "name": label,
                "availability": "available" if key in regions else "unavailable",
                "last_success_at": by_region.get(key),
            }
            for key, (label, _) in REGIONS.items()
        ],
        "maps": [named(m) for m in MAPS],
        "conditions": [{**named(c), "tier": tier(c)} for c in await conditions(db)],
        "last_success_at": max(by_region.values(), default=None),
    }


async def context(db: AsyncSession, check: Acquisition | None, now: datetime) -> Document:
    if not check or not check.discard_at or now >= check.discard_at:
        raise Problem(503, "DATA_UNAVAILABLE", "No current verified schedule is available.")
    assert check.fresh_until and check.coverage_end and check.source_time
    version = await db.get(Publication, check.publication_id)
    attempt = await db.scalar(latest(check.source, check.region, accepted=False))
    assert version and attempt
    return {
        "region": check.region,
        "publication_id": str(version.id),
        "source": attribution(check.source),
        "checked_at": instant(check.checked_at),
        "source_time": instant(check.source_time),
        "coverage": {"from": instant(check.checked_at), "to": instant(check.coverage_end)},
        "completeness": "complete" if version.complete else "partial",
        "freshness": "fresh" if now < check.fresh_until else "stale",
        "fresh_until": instant(check.fresh_until),
        "discard_at": instant(check.discard_at),
        "last_attempt_at": instant(attempt.checked_at),
        "last_attempt_ok": attempt.outcome == "accepted",
    }


def current(source: str, region: str) -> Events:
    return (
        select(Revision)
        .join(
            Event, and_(Revision.event_id == Event.id, Revision.revision == Event.current_revision)
        )
        .where(Event.source == source, Event.region == region)
    )


async def filtered(db: AsyncSession, query: Events, params: dict[str, str]) -> Events:
    if "map" in params:
        query = query.where(Revision.map_name == next(m for m in MAPS if slug(m) == params["map"]))
    if "tier" in params:
        query = query.where(Revision.tier == params["tier"])
    if "condition" in params:
        names = [c for c in await conditions(db) if slug(c) == params["condition"]]
        if not names:
            raise invalid("condition")
        query = query.where(Revision.condition.in_(names))
    return query


async def paginate(
    db: AsyncSession, query: Events, page: Page
) -> tuple[list[Revision], str | None]:
    if page.after:
        query = query.where(tuple_(Revision.starts_at, Revision.event_id) > page.after)
    rows = list(
        await db.scalars(
            query.order_by(Revision.starts_at, Revision.event_id).limit(page.limit + 1)
        )
    )
    if len(rows) <= page.limit:
        return rows, None
    last = rows[-2]
    return rows[:-1], page.following(last.starts_at, last.event_id)


async def schedule(db: AsyncSession, params: dict[str, str], now: datetime) -> Document:
    check = await db.scalar(latest(source_code(), params["region"]))
    info = await context(db, check, now)
    assert check and check.coverage_end
    page = page_for("schedule", params, now, str(check.id))
    query = (
        select(Revision)
        .join(
            Member, and_(Member.event_id == Revision.event_id, Member.revision == Revision.revision)
        )
        .where(
            Member.publication_id == check.publication_id,
            Revision.starts_at < min(page.end, check.coverage_end),
            Revision.ends_at > page.start,
        )
    )
    query = await filtered(db, query, params)
    rows, cursor = (
        await paginate(db, query, page) if page.start < check.coverage_end else ([], None)
    )
    return {
        "context": info,
        "window": {
            "from": instant(page.start),
            "to": instant(page.end),
            "as_of": instant(page.anchor),
        },
        "items": [occurrence(row) for row in rows],
        "next_cursor": cursor,
    }


async def detail(
    db: AsyncSession, params: dict[str, str], now: datetime, event_id: str
) -> Document:
    source, region = source_code(), params["region"]
    try:
        uid = UUID(event_id)
        if str(uid) != event_id.lower():
            raise ValueError
    except ValueError as exc:
        raise invalid("event_id") from exc
    rev = await db.scalar(current(source, region).where(Event.id == uid))
    if not rev:
        raise Problem(404, "EVENT_NOT_FOUND", "Event not found in this region.")
    if rev.state != "scheduled":
        check = await db.get(Acquisition, rev.check_id)
    else:
        check = await db.scalar(
            latest(source, region)
            .join(Member, Member.publication_id == Acquisition.publication_id)
            .where(Member.event_id == uid, Member.revision == rev.revision)
        )
    if not check or not check.discard_at or now >= check.discard_at:
        raise Problem(
            410, "EVENT_UNAVAILABLE", "This link is no longer current. Check the archive."
        )
    return {
        "context": await context(db, check, now),
        "event": {**occurrence(rev), "previous_interval": None},
    }


async def archive(db: AsyncSession, params: dict[str, str], now: datetime, kind: str) -> Document:
    source, region = source_code(), params["region"]
    latest_check = await db.scalar(latest(source, region, accepted=False))
    page = page_for(kind, params, now, f"{source}:{latest_check.id if latest_check else '-'}")
    first = await db.scalar(
        select(func.min(Revision.observed_at))
        .join(Event)
        .where(Event.source == source, Event.region == region, Revision.observed_at.is_not(None))
    )
    spans = await coverage(db, source, region, page)
    seconds = sum((b - a).total_seconds() for a, b in spans)
    origin = attribution(source)
    info = {
        "coverage_ratio": min(1.0, seconds / (page.end - page.start).total_seconds()),
        "first_observed_at": instant(first) if first else None,
        "source": origin if latest_check else None,
    }
    query = current(source, region).where(
        Revision.observed_at < page.end,
        Revision.ends_at > page.start,
        Revision.starts_at < page.end,
    )
    query = await filtered(db, query, params)
    if kind == "history":
        rows, cursor = await paginate(db, query, page)
        return {
            **info,
            "items": [
                {**occurrence(r), "observed_at": instant(r.observed_at), "source": origin}
                for r in rows
                if r.observed_at
            ],
            "next_cursor": cursor,
        }
    samples = list(await db.scalars(query))
    counts, hours = metrics(samples, page, spans)
    return {
        **info,
        "total": sum(counts.values()),
        "daily": daily(samples, page, spans),
        "items": [
            {"condition": named(c), "count": n, "per_hour": n / hours if hours else None}
            for c, n in sorted(counts.items(), key=lambda v: (-v[1], v[0]))
        ],
    }
