"""Transactional publication. Acquire the collector lock before calling record()."""

import hashlib
from datetime import datetime, timedelta
from uuid import uuid4

from sqlalchemy import Select, and_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from pulse.config import interval
from pulse.models import Acquisition, Event, Member, Publication, Revision, Snapshot
from pulse.sources import PARSER, Batch, Fetch, InvalidBatch, Slot, parse


def latest(source: str, region: str, *, accepted: bool = True) -> Select[tuple[Acquisition]]:
    query = select(Acquisition).where(Acquisition.source == source, Acquisition.region == region)
    if accepted:
        query = query.where(Acquisition.outcome == "accepted")
    return query.order_by(Acquisition.checked_at.desc()).limit(1)


async def record(
    db: AsyncSession, source: str, region: str, fetched: Fetch, keep_raw: bool = False
) -> Acquisition:
    prior = await db.scalar(latest(source, region))
    at = fetched.checked
    period = interval()
    check = Acquisition(
        id=uuid4(),
        source=source,
        region=region,
        checked_at=at,
        status=fetched.status,
        digest=fetched.digest,
        outcome="rejected",
        parser=PARSER,
        retry_at=fetched.retry,
        interval_seconds=period,
    )
    try:
        if fetched.error:
            raise InvalidBatch(fetched.error)
        batch = parse(source, region, fetched)
        if at >= batch.timestamp + timedelta(seconds=6 * period):
            raise InvalidBatch("expired_source")
        if prior:
            if prior.checked_at >= at or (
                prior.source_time and prior.source_time > batch.timestamp
            ):
                raise InvalidBatch("out_of_order")
            if len(batch.slots) < prior.item_count * 0.6:
                raise InvalidBatch("sudden_drop")
    except InvalidBatch as exc:
        check.detail = str(exc)
        db.add(check)
        return check

    if keep_raw:
        await db.execute(
            insert(Snapshot)
            .values(digest=check.digest, fetched_at=at, payload=fetched.body)
            .on_conflict_do_nothing()
        )
    check.source_time = batch.timestamp
    check.coverage_end = batch.until
    check.fresh_until = min(batch.timestamp + timedelta(seconds=3 * period), batch.until)
    check.discard_at = min(batch.timestamp + timedelta(seconds=6 * period), batch.until)
    check.item_count = len(batch.slots)
    check.outcome = "accepted"
    index = {s.identity: s for s in batch.slots}
    payload = [str(batch.complete), *(key + slot.tier for key, slot in sorted(index.items()))]
    digest = hashlib.sha256("|".join(payload).encode()).hexdigest()
    previous = await db.get(Publication, prior.publication_id) if prior else None
    changed = not previous or previous.digest != digest
    publication = previous
    if changed:
        publication = Publication(
            source=source, region=region, created_at=at, digest=digest, complete=batch.complete
        )
        db.add(publication)
        await db.flush()
    assert publication
    check.publication_id = publication.id
    db.add(check)
    await db.flush()
    await reconcile(db, check, batch, index, changed)
    return check


async def reconcile(
    db: AsyncSession, check: Acquisition, batch: Batch, index: dict[str, Slot], changed: bool
) -> None:
    # A fresh source snapshot inside the original interval, not a forecast, is evidence.
    at = check.checked_at
    assert check.fresh_until is not None
    current = (
        select(Event, Revision)
        .join(
            Revision,
            and_(Event.id == Revision.event_id, Event.current_revision == Revision.revision),
        )
        .where(
            Event.source == check.source,
            Event.region == check.region,
            Revision.ends_at > at,
            Revision.starts_at < batch.until,
        )
    )
    existing = {e.identity: (e, r) for e, r in await db.execute(current)}
    revisions: list[Revision] = []
    members: list[Member] = []
    for key, slot in index.items():
        observed = at if slot.start <= batch.timestamp and at < check.fresh_until else None
        if key in existing:
            event, rev = existing.pop(key)
            if rev.state == "scheduled" and rev.tier == slot.tier:
                if rev.observed_at is None and observed:
                    rev.observed_at = observed
            else:
                event.current_revision += 1
                revisions.append(
                    revision(event, check, slot, "scheduled", rev.observed_at or observed)
                )
        else:
            event = Event(
                id=uuid4(),
                source=check.source,
                region=check.region,
                identity=key,
                current_revision=1,
            )
            db.add(event)
            revisions.append(revision(event, check, slot, "scheduled", observed))
        if changed:
            members.append(
                Member(
                    publication_id=check.publication_id,
                    event_id=event.id,
                    revision=event.current_revision,
                )
            )
    # Only a complete overlapping window can contradict an earlier announcement.
    if batch.complete:
        for event, rev in existing.values():
            if rev.state != "scheduled":
                continue
            event.current_revision += 1
            old = Slot(rev.map_name, rev.condition, rev.starts_at, rev.ends_at)
            revisions.append(revision(event, check, old, "unconfirmed", rev.observed_at))
    await db.flush()
    db.add_all(revisions)
    await db.flush()
    db.add_all(members)


def revision(
    event: Event, check: Acquisition, slot: Slot, state: str, observed: "datetime | None"
) -> Revision:
    return Revision(
        event_id=event.id,
        revision=event.current_revision,
        check_id=check.id,
        recorded_at=check.checked_at,
        map_name=slot.map_name,
        condition=slot.condition,
        tier=slot.tier,
        starts_at=slot.start,
        ends_at=slot.end,
        state=state,
        observed_at=observed,
    )
