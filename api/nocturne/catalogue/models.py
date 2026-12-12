from __future__ import annotations

from datetime import UTC, datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import CheckConstraint, Index, Integer, String, Text, text
from sqlalchemy.orm import Mapped, mapped_column

from nocturne.db import Base, Money, UTCDateTime


class Category(StrEnum):
    CONCERT = "concert"
    CONFERENCE = "conference"
    SPORTS = "sports"
    THEATRE = "theatre"
    WORKSHOP = "workshop"
    FESTIVAL = "festival"


def _now() -> datetime:
    return datetime.now(UTC)


class Event(Base):
    """Something on the programme.

    ``capacity`` is every seat ever offered (initial seats plus any added
    later); ``seats_available`` is what is left to sell. Their difference is
    the number of seats held by confirmed bookings.

    Deleting an event sets ``withdrawn_at`` instead of removing the row, so
    past bookings keep pointing at something. Codes only have to be unique
    among events that have not been withdrawn (a partial unique index).
    """

    __tablename__ = "events"
    __table_args__ = (
        CheckConstraint("seats_available >= 0", name="seats_not_negative"),
        CheckConstraint("capacity >= seats_available", name="capacity_covers_seats"),
        CheckConstraint("price >= 0", name="price_not_negative"),
        Index(
            "uq_events_live_code",
            "code",
            unique=True,
            sqlite_where=text("withdrawn_at IS NULL"),
            postgresql_where=text("withdrawn_at IS NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(16))
    name: Mapped[str] = mapped_column(String(120))
    venue: Mapped[str] = mapped_column(String(160))
    category: Mapped[str] = mapped_column(String(20), index=True)
    description: Mapped[str] = mapped_column(Text, default="")
    starts_at: Mapped[datetime] = mapped_column(UTCDateTime(), index=True)
    price: Mapped[Decimal] = mapped_column(Money())
    seats_available: Mapped[int] = mapped_column(Integer)
    capacity: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=_now)
    withdrawn_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), default=None)

    def has_started(self, now: datetime) -> bool:
        return self.starts_at <= now
