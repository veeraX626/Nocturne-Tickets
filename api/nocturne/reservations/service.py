"""Use cases for bookings. Knows nothing about HTTP."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from nocturne.accounts.models import Account
from nocturne.catalogue.models import Event
from nocturne.catalogue.service import CatalogueService
from nocturne.problems import Conflict, Forbidden, NotFound
from nocturne.reservations import seats
from nocturne.reservations.models import Booking, BookingStatus


class EventStarted(Conflict):
    slug = "event-started"


class SoldOut(Conflict):
    slug = "sold-out"


class NotEnoughSeats(Conflict):
    slug = "not-enough-seats"


class AlreadyCancelled(Conflict):
    slug = "already-cancelled"


def _shortfall(event: Event, wanted: int) -> Conflict:
    """The right refusal for an event that cannot supply ``wanted`` seats."""
    if event.seats_available == 0:
        return SoldOut(f"{event.code} is sold out.", seats_available=0)
    noun = "seat is" if event.seats_available == 1 else "seats are"
    return NotEnoughSeats(
        f"Only {event.seats_available} {noun} left for {event.code}.",
        seats_available=event.seats_available,
        requested=wanted,
    )


class BookingService:
    def __init__(self, session: Session) -> None:
        self._session = session
        self._catalogue = CatalogueService(session)

    def book(self, guest: Account, event_id: int, tickets: int) -> Booking:
        now = datetime.now(UTC)
        event = self._catalogue.get(event_id)
        if event.has_started(now):
            raise EventStarted(f"{event.name} has already started, so it can no longer be booked.")
        if tickets > event.seats_available:
            raise _shortfall(event, tickets)

        if not seats.take(self._session, event.id, tickets, now):
            # Someone else got there between our read and our write.
            self._session.rollback()
            self._session.refresh(event)
            raise _shortfall(event, tickets)

        booking = Booking(
            account_id=guest.id,
            event=event,
            tickets=tickets,
            unit_price=event.price,
            total_price=event.price * tickets,
            status=BookingStatus.CONFIRMED,
            booked_at=now,
        )
        self._session.add(booking)
        self._session.commit()
        return booking

    def bookings_of(self, guest: Account) -> Sequence[Booking]:
        query = (
            select(Booking)
            .where(Booking.account_id == guest.id)
            .order_by(Booking.booked_at.desc(), Booking.id.desc())
        )
        return self._session.scalars(query).all()

    def cancel(self, guest: Account, booking_id: int) -> Booking:
        now = datetime.now(UTC)
        booking = self._session.get(Booking, booking_id)
        if booking is None:
            raise NotFound(f"There is no booking with id {booking_id}.")
        if booking.account_id != guest.id:
            raise Forbidden("Only the person who made this booking can cancel it.")
        if not booking.is_confirmed:
            raise AlreadyCancelled(f"Booking {booking.reference} is already cancelled.")
        if booking.event.has_started(now):
            raise EventStarted(
                f"{booking.event.name} has already started, so this booking can't be cancelled."
            )

        flipped = self._session.execute(
            update(Booking)
            .where(Booking.id == booking.id, Booking.status == BookingStatus.CONFIRMED)
            .values(status=BookingStatus.CANCELLED, cancelled_at=now)
            .execution_options(synchronize_session="fetch")
        )
        if flipped.rowcount != 1:  # type: ignore[attr-defined]
            self._session.rollback()
            raise AlreadyCancelled(f"Booking {booking.reference} is already cancelled.")
        seats.give_back(self._session, booking.event_id, booking.tickets)
        self._session.commit()
        self._session.refresh(booking)
        return booking

    def add_seats(self, event_id: int, extra: int) -> Event:
        event = self._catalogue.get(event_id)
        if not seats.add(self._session, event.id, extra, datetime.now(UTC)):
            self._session.rollback()
            raise EventStarted(f"{event.name} has already started; seats can't be added now.")
        self._session.commit()
        self._session.refresh(event)
        return event


def void_bookings(session: Session, event: Event) -> None:
    """When an event is withdrawn, its confirmed bookings are cancelled with it."""
    session.execute(
        update(Booking)
        .where(Booking.event_id == event.id, Booking.status == BookingStatus.CONFIRMED)
        .values(status=BookingStatus.CANCELLED, cancelled_at=datetime.now(UTC))
        .execution_options(synchronize_session="fetch")
    )
