"""Independent scheduler; one network consumer per PostgreSQL cluster/database."""

import argparse
import asyncio
import logging
import os
import signal
from datetime import UTC, timedelta

import httpx
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from sqlalchemy import delete, func, select, text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from pulse.config import enabled_regions, engine, interval, now_utc, source_code
from pulse.models import Acquisition, Snapshot
from pulse.publisher import latest, record
from pulse.sources import Fetch, download

log = logging.getLogger("collector")
LOCK = 478021013


async def cycle(db: AsyncEngine, client: httpx.AsyncClient, retention: int) -> bool:
    source, regions = source_code(), enabled_regions()
    success = True
    async with db.connect() as guard:
        if not await guard.scalar(text(f"SELECT pg_try_advisory_lock({LOCK})")):
            return False
        await guard.commit()
        try:
            async with AsyncSession(db) as session, session.begin():
                backoff = await session.scalar(
                    select(func.max(Acquisition.retry_at)).where(Acquisition.source == source)
                )
                if retention:
                    await session.execute(
                        delete(Snapshot).where(
                            Snapshot.fetched_at < now_utc() - timedelta(hours=retention)
                        )
                    )
            if backoff and backoff > now_utc():
                log.warning("source=%s backoff_until=%s", source, backoff)
                return False
            shared: Fetch | None = None
            for region in regions:
                async with AsyncSession(db) as session:
                    previous = await session.scalar(latest(source, region, accepted=False))
                    if previous and previous.checked_at > now_utc() - timedelta(
                        seconds=interval() - 10
                    ):
                        success &= previous.outcome == "accepted"
                        continue
                if not shared:
                    fetched = await download(client, source, region)
                    if source == "embark":
                        shared = fetched
                else:
                    fetched = shared
                async with AsyncSession(db, expire_on_commit=False) as session, session.begin():
                    result = await record(session, source, region, fetched, retention > 0)
                log.info(
                    "source=%s region=%s status=%s outcome=%s reason=%s items=%d checked=%s",
                    source,
                    region,
                    fetched.status,
                    result.outcome,
                    result.detail,
                    result.item_count,
                    result.checked_at,
                )
                success &= result.outcome == "accepted"
                if fetched.retry or fetched.status in (401, 403):
                    break
        finally:
            await guard.execute(text(f"SELECT pg_advisory_unlock({LOCK})"))
    return success


async def healthy(db: AsyncEngine) -> bool:
    """Probe local evidence only. Never fetch on behalf of a health check."""
    source = source_code()
    async with AsyncSession(db) as session:
        for region in enabled_regions():
            check = await session.scalar(latest(source, region))
            if not check or not check.fresh_until or check.fresh_until <= now_utc():
                return False
    return True


async def main(once: bool, check: bool) -> int:
    retention = int(os.getenv("RAW_RETENTION_HOURS", "0"))
    if not 0 <= retention <= 720:
        raise ValueError("RAW_RETENTION_HOURS must be 0..720")
    enabled_regions()
    db = engine()
    try:
        if check:
            return 0 if await healthy(db) else 1
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(12, connect=6), follow_redirects=False
        ) as client:
            if once:
                return 0 if await cycle(db, client, retention) else 1
            done = asyncio.Event()
            if os.name != "nt":
                for sig in (signal.SIGINT, signal.SIGTERM):
                    asyncio.get_running_loop().add_signal_handler(sig, done.set)
            scheduler = AsyncIOScheduler(timezone=UTC)
            scheduler.add_job(
                cycle,
                "interval",
                # Poll the local due time after restarts so no full interval is lost.
                seconds=30,
                next_run_time=now_utc(),
                args=[db, client, retention],
                max_instances=1,
                coalesce=True,
                misfire_grace_time=60,
            )
            scheduler.start()
            await done.wait()
            scheduler.shutdown(wait=False)
    finally:
        await db.dispose()
    return 0


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    parser = argparse.ArgumentParser()
    parser.add_argument("--once", action="store_true")
    parser.add_argument("--check", action="store_true")
    logging.getLogger("apscheduler").setLevel(logging.WARNING)
    args = parser.parse_args()
    raise SystemExit(asyncio.run(main(args.once, args.check)))
