"""Small, atomic database operations shared by relay instances."""

import asyncio
import logging
from collections.abc import Callable

from sqlalchemy import case, delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from .db import OwnerQuota, Share

logger = logging.getLogger(__name__)


async def admit(db: AsyncSession, owner: str, minute: int, limit: int) -> bool:
    # A separate short transaction counts failed and successful operations alike.
    insert = pg_insert if db.get_bind().dialect.name == "postgresql" else sqlite_insert
    quota = OwnerQuota
    new_minute = quota.minute < minute
    stmt = (
        insert(quota)
        .values(owner=owner, minute=minute, used=1)
        .on_conflict_do_update(
            index_elements=[quota.owner],
            set_={
                "minute": case((new_minute, minute), else_=quota.minute),
                "used": case((new_minute, 1), else_=quota.used + 1),
            },
            where=new_minute | (quota.used < limit),
        )
        .returning(quota.used)
    )
    admitted = await db.scalar(stmt)
    await db.commit()
    return admitted is not None


async def sweep(db: AsyncSession, now: int, batch: int = 500) -> None:
    expired = (
        select(Share.id)
        .where(Share.expires <= now)
        .order_by(Share.expires, Share.id)
        .limit(batch)
    )
    await db.execute(
        delete(Share)
        .where(Share.id.in_(expired))
        .execution_options(synchronize_session=False)
    )
    stale = (
        select(OwnerQuota.owner)
        .where(OwnerQuota.minute < now // 60 - 1)
        .order_by(OwnerQuota.minute, OwnerQuota.owner)
        .limit(batch)
    )
    await db.execute(
        delete(OwnerQuota)
        .where(OwnerQuota.owner.in_(stale), OwnerQuota.minute < now // 60 - 1)
        .execution_options(synchronize_session=False)
    )
    await db.commit()


async def cleanup(
    factory: async_sessionmaker[AsyncSession], clock: Callable[[], float], interval: int
) -> None:
    while True:
        try:
            async with factory() as db:
                await sweep(db, int(clock()))
        except SQLAlchemyError:
            logger.warning("Relay retention sweep unavailable")
        await asyncio.sleep(interval)
