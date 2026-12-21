import asyncio

from alembic import context
from sqlalchemy.ext.asyncio import create_async_engine

from app.db import Base
from app.main import Settings


def run(conn):
    context.configure(connection=conn, target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()


async def migrate():
    engine = create_async_engine(Settings().database_url, hide_parameters=True)
    async with engine.connect() as conn:
        await conn.run_sync(run)
    await engine.dispose()


asyncio.run(migrate())
