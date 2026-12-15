import asyncio

from alembic import context
from sqlalchemy import Connection

from pulse.config import engine
from pulse.models import Base


def migrate(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=Base.metadata, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()


async def run() -> None:
    db = engine()
    async with db.connect() as conn:
        await conn.run_sync(migrate)
    await db.dispose()


asyncio.run(run())
