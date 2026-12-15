from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    LargeBinary,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    type_annotation_map = {datetime: DateTime(timezone=True)}


class Acquisition(Base):
    """A source check; several regions can share the same response hash."""

    __tablename__ = "acquisitions"
    __table_args__ = (
        Index("acquisition_recent", "source", "region", text("checked_at DESC")),
        ForeignKeyConstraint(
            ["publication_id", "source", "region"],
            ["publications.id", "publications.source", "publications.region"],
        ),
    )
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    source: Mapped[str]
    region: Mapped[str]
    checked_at: Mapped[datetime]
    outcome: Mapped[str]
    detail: Mapped[str | None]
    status: Mapped[int | None]
    digest: Mapped[str | None]
    parser: Mapped[str]
    publication_id: Mapped[UUID | None] = mapped_column(ForeignKey("publications.id"))
    source_time: Mapped[datetime | None]
    fresh_until: Mapped[datetime | None]
    discard_at: Mapped[datetime | None]
    coverage_end: Mapped[datetime | None]
    interval_seconds: Mapped[int]
    item_count: Mapped[int] = mapped_column(default=0)
    retry_at: Mapped[datetime | None]


class Snapshot(Base):
    __tablename__ = "snapshots"
    digest: Mapped[str] = mapped_column(primary_key=True)
    fetched_at: Mapped[datetime]
    payload: Mapped[bytes] = mapped_column(LargeBinary)


class Publication(Base):
    __tablename__ = "publications"
    __table_args__ = (UniqueConstraint("id", "source", "region"),)
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    source: Mapped[str]
    region: Mapped[str]
    created_at: Mapped[datetime]
    digest: Mapped[str]
    complete: Mapped[bool]


class Event(Base):
    __tablename__ = "events"
    __table_args__ = (UniqueConstraint("source", "region", "identity"),)
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    source: Mapped[str]
    region: Mapped[str]
    identity: Mapped[str]
    current_revision: Mapped[int]


class Revision(Base):
    __tablename__ = "revisions"
    __table_args__ = (
        Index("revision_starts", "starts_at", "event_id"),
        Index(
            "observed_history",
            "observed_at",
            "event_id",
            postgresql_where=text("observed_at IS NOT NULL"),
        ),
    )
    event_id: Mapped[UUID] = mapped_column(ForeignKey("events.id"), primary_key=True)
    revision: Mapped[int] = mapped_column(primary_key=True)
    check_id: Mapped[UUID] = mapped_column(ForeignKey("acquisitions.id"))
    recorded_at: Mapped[datetime]
    map_name: Mapped[str]
    condition: Mapped[str]
    tier: Mapped[str]
    starts_at: Mapped[datetime]
    ends_at: Mapped[datetime]
    state: Mapped[str]
    observed_at: Mapped[datetime | None]


class Member(Base):
    __tablename__ = "members"
    __table_args__ = (
        Index("member_history", "event_id", "revision"),
        ForeignKeyConstraint(
            ["event_id", "revision"], ["revisions.event_id", "revisions.revision"]
        ),
    )
    publication_id: Mapped[UUID] = mapped_column(ForeignKey("publications.id"), primary_key=True)
    event_id: Mapped[UUID] = mapped_column(primary_key=True)
    revision: Mapped[int]
