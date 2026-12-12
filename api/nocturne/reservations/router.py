from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, status

from nocturne.catalogue.schemas import EventView
from nocturne.deps import Admin, Caller, DbSession
from nocturne.reservations.schemas import BookingView, SeatTopUp, TicketRequest
from nocturne.reservations.service import BookingService

router = APIRouter(prefix="/api", tags=["reservations"])


@router.post("/events/{event_id}/book", status_code=status.HTTP_201_CREATED)
def book(event_id: int, request: TicketRequest, db: DbSession, caller: Caller) -> BookingView:
    booking = BookingService(db).book(caller, event_id, request.tickets)
    return BookingView.of(booking, datetime.now(UTC))


@router.post("/events/{event_id}/add-seats")
def add_seats(event_id: int, top_up: SeatTopUp, db: DbSession, _admin: Admin) -> EventView:
    return EventView.model_validate(BookingService(db).add_seats(event_id, top_up.seats))


@router.get("/bookings/me")
def my_bookings(db: DbSession, caller: Caller) -> list[BookingView]:
    now = datetime.now(UTC)
    return [BookingView.of(b, now) for b in BookingService(db).bookings_of(caller)]


@router.post("/bookings/{booking_id}/cancel")
def cancel(booking_id: int, db: DbSession, caller: Caller) -> BookingView:
    booking = BookingService(db).cancel(caller, booking_id)
    return BookingView.of(booking, datetime.now(UTC))
