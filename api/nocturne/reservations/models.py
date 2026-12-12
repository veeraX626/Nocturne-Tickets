from __future__ import annotations

import secrets
from datetime import datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import CheckConstraint, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from nocturne.accounts.models import Account
from nocturne.catalogue.models import Event
from nocturne.db import Base, Money, UTCDateTime
from nocturne.timekeeping import utcnow

# No 0/O or 1/I: references get read out over the phone at the door.
REFERENCE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def new_reference() -> str:
    raw = "".join(secrets.choice(REFERENCE_ALPHABET) for _ in range(8))
    return f"{raw[:4]}-{raw[4:]}"


class BookingStatus(StrEnum):
    CONFIRMED = "confirmed"
    CANCELLED = "cancelled"


class Booking(Base):
    __tablename__ = "bookings"
    __table_args__ = (
        CheckConstraint("tickets >= 1", name="at_least_one_ticket"),
        CheckConstraint("status IN ('confirmed', 'cancelled')", name="known_status"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    reference: Mapped[str] = mapped_column(String(9), unique=True, default=new_reference)
    account_id: Mapped[int] = mapped_column(ForeignKey("accounts.id"), index=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id"), index=True)
    tickets: Mapped[int] = mapped_column(Integer)
    # Snapshot of the price when booked; later price changes do not touch it.
    unit_price: Mapped[Decimal] = mapped_column(Money())
    total_price: Mapped[Decimal] = mapped_column(Money())
    status: Mapped[str] = mapped_column(String(10), default=BookingStatus.CONFIRMED.value)
    booked_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)
    cancelled_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), default=None)

    event: Mapped[Event] = relationship(lazy="joined")
    # Loaded only where asked for (the box office overview), never by accident.
    account: Mapped[Account] = relationship(lazy="raise")

    @property
    def is_confirmed(self) -> bool:
        return self.status == BookingStatus.CONFIRMED

    def is_cancellable(self, now: datetime) -> bool:
        return self.is_confirmed and not self.event.has_started(now)
