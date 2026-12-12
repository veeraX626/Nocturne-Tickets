from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any

from pydantic import BaseModel, BeforeValidator

from nocturne.catalogue.models import Category
from nocturne.catalogue.schemas import Rupees
from nocturne.reservations.models import Booking, BookingStatus


def _whole_number_from_one(label: str) -> BeforeValidator:
    """Accept only real JSON integers >= 1: no 2.5, no "2", no true, no null."""

    def check(value: Any) -> int:
        if isinstance(value, bool) or not isinstance(value, int) or value < 1:
            raise ValueError(f"{label} must be a whole number of at least 1")
        if value > 100_000:
            raise ValueError(f"{label} must be at most 100000")
        return value

    return BeforeValidator(check)


class TicketRequest(BaseModel):
    tickets: Annotated[int, _whole_number_from_one("tickets")]


class SeatTopUp(BaseModel):
    seats: Annotated[int, _whole_number_from_one("seats")]


class EventSummary(BaseModel):
    id: int
    code: str
    name: str
    venue: str
    category: Category
    starts_at: datetime
    withdrawn: bool


class BookingView(BaseModel):
    id: int
    reference: str
    tickets: int
    unit_price: Rupees
    total_price: Rupees
    status: BookingStatus
    booked_at: datetime
    cancelled_at: datetime | None
    cancellable: bool
    event: EventSummary

    @classmethod
    def of(cls, booking: Booking, now: datetime) -> BookingView:
        event = booking.event
        return cls(
            id=booking.id,
            reference=booking.reference,
            tickets=booking.tickets,
            unit_price=booking.unit_price,
            total_price=booking.total_price,
            status=BookingStatus(booking.status),
            booked_at=booking.booked_at,
            cancelled_at=booking.cancelled_at,
            cancellable=booking.is_cancellable(now),
            event=EventSummary(
                id=event.id,
                code=event.code,
                name=event.name,
                venue=event.venue,
                category=Category(event.category),
                starts_at=event.starts_at,
                withdrawn=event.withdrawn_at is not None,
            ),
        )
