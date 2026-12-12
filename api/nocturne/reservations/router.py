from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Query, status

from nocturne.catalogue.schemas import EventView
from nocturne.deps import Admin, Caller, DbSession
from nocturne.reservations.schemas import (
    BookingCriteria,
    BookingPage,
    BookingView,
    GuestBookingView,
    SeatTopUp,
    TicketRequest,
)
from nocturne.reservations.service import BookingService
from nocturne.timekeeping import utcnow

router = APIRouter(prefix="/api", tags=["reservations"])


@router.post("/events/{event_id}/book", status_code=status.HTTP_201_CREATED)
def book(event_id: int, request: TicketRequest, db: DbSession, caller: Caller) -> BookingView:
    booking = BookingService(db).book(caller, event_id, request.tickets)
    return BookingView.of(booking, utcnow())


@router.post("/events/{event_id}/add-seats")
def add_seats(event_id: int, top_up: SeatTopUp, db: DbSession, _admin: Admin) -> EventView:
    return EventView.model_validate(BookingService(db).add_seats(event_id, top_up.seats))


@router.get("/bookings/me")
def my_bookings(db: DbSession, caller: Caller) -> list[BookingView]:
    now = utcnow()
    return [BookingView.of(b, now) for b in BookingService(db).bookings_of(caller)]


@router.get("/bookings")
def booking_overview(
    criteria: Annotated[BookingCriteria, Query()], db: DbSession, _admin: Admin
) -> BookingPage:
    """Every booking with who made it, for the box office. Newest first, paged."""
    now = utcnow()
    bookings, total = BookingService(db).overview(criteria)
    return BookingPage(
        items=[GuestBookingView.with_guest(b, now) for b in bookings],
        total=total,
        limit=criteria.limit,
        offset=criteria.offset,
    )


@router.get("/bookings/{booking_id}")
def show_booking(booking_id: int, db: DbSession, caller: Caller) -> BookingView:
    """One booking, for the guest who made it or the box office. Declared after ``/me``."""
    return BookingView.of(BookingService(db).booking_for(caller, booking_id), utcnow())


@router.post("/bookings/{booking_id}/cancel")
def cancel(booking_id: int, db: DbSession, caller: Caller) -> BookingView:
    booking = BookingService(db).cancel(caller, booking_id)
    return BookingView.of(booking, utcnow())
