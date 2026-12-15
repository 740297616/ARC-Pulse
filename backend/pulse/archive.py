"""Evidence windows and history, separate from presentation-time schedule freshness."""

from bisect import bisect_right
from collections import Counter
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from pulse.models import Acquisition, Publication, Revision
from pulse.query import Page
from pulse.sources import DAY

type Segments = list[tuple[datetime, datetime]]


async def coverage(db: AsyncSession, source: str, region: str, page: Page) -> Segments:
    # A successful poll covers at most one expected cadence. A failed check stops
    # the preceding segment immediately, even if a cached schedule is still fresh.
    query = (
        select(
            Acquisition.checked_at,
            Acquisition.fresh_until,
            Acquisition.interval_seconds,
            Publication.complete,
        )
        .outerjoin(Publication, Acquisition.publication_id == Publication.id)
        .where(
            Acquisition.source == source,
            Acquisition.region == region,
            Acquisition.checked_at >= page.start - timedelta(minutes=30),
            Acquisition.checked_at < page.end,
        )
        .order_by(Acquisition.checked_at)
    )
    rows = (await db.execute(query)).all()
    spans: Segments = []
    for i, (at, fresh, period, complete) in enumerate(rows):
        if not complete or not fresh:
            continue
        next_at = rows[i + 1][0] if i + 1 < len(rows) else page.end
        until = min(next_at, fresh, at + timedelta(seconds=period), page.end)
        begin = max(at, page.start)
        if begin < until:
            spans.append((begin, until))
    return spans


def metrics(
    revisions: list[Revision], page: Page, spans: Segments
) -> tuple[Counter[str], float | None]:
    """Count distinct current confirmed occurrences. Only compare rates on covered starts."""
    counts: Counter[str] = Counter()
    seconds = sum((b - a).total_seconds() for a, b in spans)
    comparable = (
        page.end - page.start >= DAY and seconds >= 0.95 * (page.end - page.start).total_seconds()
    )
    boundaries = [a for a, _ in spans]
    for rev in revisions:
        if rev.state != "scheduled" or rev.starts_at < page.start:
            continue
        counts[rev.condition] += 1
        idx = bisect_right(boundaries, rev.starts_at) - 1
        if idx < 0 or spans[idx][1] <= rev.starts_at:
            comparable = False
    return counts, seconds / 3600 if comparable else None
