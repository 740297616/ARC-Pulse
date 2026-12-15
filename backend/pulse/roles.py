"""Run at the end of a successful migration, never in a web worker."""

import asyncio
import re
from pathlib import Path

from sqlalchemy import text

from pulse.config import engine


async def configure() -> None:
    db = engine()
    async with db.begin() as conn:
        for role in ("pulse_reader", "pulse_writer"):
            if await conn.scalar(
                text("SELECT 1 FROM pg_roles WHERE rolname=:name"), {"name": role}
            ):
                continue
            value = (await asyncio.to_thread(Path(f"/roles/{role}/{role}").read_text)).strip()
            if not re.fullmatch("[a-f0-9]{64}", value):
                raise RuntimeError("Invalid role file")
            # Identifiers and hex string are local constants/validated above. CREATE ROLE
            # does not accept bind placeholders in the PASSWORD clause.
            await conn.exec_driver_sql(f"CREATE ROLE {role} LOGIN PASSWORD '{value}'")
        await conn.exec_driver_sql("REVOKE CREATE ON SCHEMA public FROM PUBLIC")
        await conn.exec_driver_sql(
            "GRANT SELECT ON alembic_version, events, revisions, publications, acquisitions, members TO pulse_reader"
        )
        await conn.exec_driver_sql(
            "GRANT SELECT, INSERT ON acquisitions, publications, members, snapshots TO pulse_writer"
        )
        await conn.exec_driver_sql(
            "GRANT SELECT, INSERT, UPDATE ON events, revisions TO pulse_writer"
        )
        await conn.exec_driver_sql("GRANT DELETE ON snapshots TO pulse_writer")
    await db.dispose()


if __name__ == "__main__":
    asyncio.run(configure())
