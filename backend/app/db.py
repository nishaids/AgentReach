from typing import Any

from sqlalchemy import JSON, BigInteger, Index, UniqueConstraint
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class Room(Base):
    __tablename__ = "profiles"
    owner: Mapped[str] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(primary_key=True)
    revision: Mapped[str]
    payload: Mapped[dict[str, Any]] = mapped_column(JSON)


class Operation(Base):
    __tablename__ = "operations"
    __table_args__ = (UniqueConstraint("owner", "key", "revision"),)
    owner: Mapped[str] = mapped_column(primary_key=True)
    op: Mapped[str] = mapped_column(primary_key=True)
    key: Mapped[str]
    digest: Mapped[str]
    revision: Mapped[str]


class Share(Base):
    __tablename__ = "shares"
    __table_args__ = (
        Index("ix_share_owner_key", "owner", "key"),
        Index("ix_share_expiry", "expires", "id"),
    )
    id: Mapped[str] = mapped_column(primary_key=True)
    digest: Mapped[str]
    owner: Mapped[str]
    key: Mapped[str]
    expires: Mapped[int] = mapped_column(BigInteger)
    revoked: Mapped[bool]
    payload: Mapped[dict[str, Any]] = mapped_column(JSON)


class OwnerQuota(Base):
    __tablename__ = "owner_quotas"
    __table_args__ = (Index("ix_quota_minute", "minute", "owner"),)
    owner: Mapped[str] = mapped_column(primary_key=True)
    minute: Mapped[int] = mapped_column(BigInteger)
    used: Mapped[int]
