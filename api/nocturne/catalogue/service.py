"""Use cases for the programme of events. Knows nothing about HTTP."""

from __future__ import annotations

from collections.abc import Callable, Sequence
from datetime import datetime

from sqlalchemy import Select, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from nocturne.catalogue.models import Event
from nocturne.catalogue.schemas import EventDraft
from nocturne.catalogue.search import SearchCriteria
from nocturne.problems import Conflict, InvalidRequest, NotFound
from nocturne.timekeeping import utcnow


class EventCodeTaken(Conflict):
    slug = "event-code-taken"


class StartsInThePast(InvalidRequest):
    slug = "starts-in-the-past"


def _columns(draft: EventDraft) -> dict[str, object]:
    """The draft's descriptive fields as plain column values (enums as their strings)."""
    fields = draft.model_dump(exclude={"seats_available"})
    fields["category"] = draft.category.value
    return fields


def live_events() -> Select[Event]:
    """Events that have not been withdrawn."""
    return select(Event).where(Event.withdrawn_at.is_(None))


WithdrawalListener = Callable[[Session, Event], None]


class CatalogueService:
    def __init__(self, session: Session, on_withdraw: Sequence[WithdrawalListener] = ()) -> None:
        self._session = session
        # Other modules (bookings) react to a withdrawal inside the same
        # transaction, without the catalogue having to know about them.
        self._on_withdraw = on_withdraw

    # -- reading --------------------------------------------------------------

    def get(self, event_id: int) -> Event:
        event = self._session.scalars(live_events().where(Event.id == event_id)).first()
        if event is None:
            raise NotFound(f"There is no event with id {event_id}.")
        return event

    def programme(self, *, include_past: bool = False) -> Sequence[Event]:
        query = live_events().order_by(Event.starts_at, Event.id)
        if not include_past:
            query = query.where(Event.starts_at > utcnow())
        return self._session.scalars(query).all()

    def search(self, criteria: SearchCriteria) -> Sequence[Event]:
        upcoming = live_events().where(Event.starts_at > utcnow())
        query = criteria.narrow(upcoming).order_by(Event.starts_at, Event.id)
        return self._session.scalars(query).all()

    # -- writing --------------------------------------------------------------

    def schedule(self, draft: EventDraft) -> Event:
        self._refuse_past_start(draft.starts_at)
        self._refuse_taken_code(draft.code)
        event = Event(
            **_columns(draft),
            seats_available=draft.seats_available,
            capacity=draft.seats_available,
        )
        self._session.add(event)
        self._commit(draft.code)
        return event

    def replace_details(self, event_id: int, draft: EventDraft) -> Event:
        """PUT semantics for the descriptive fields. Seats only move via bookings
        and add-seats, so ``seats_available`` in the draft is ignored here."""
        event = self.get(event_id)
        if draft.starts_at != event.starts_at:
            self._refuse_past_start(draft.starts_at)
        self._refuse_taken_code(draft.code, other_than=event.id)
        for field, value in _columns(draft).items():
            setattr(event, field, value)
        self._commit(draft.code)
        return event

    def withdraw(self, event_id: int) -> Event:
        event = self.get(event_id)
        event.withdrawn_at = utcnow()
        for listener in self._on_withdraw:
            listener(self._session, event)
        self._session.commit()
        return event

    # -- rules ----------------------------------------------------------------

    @staticmethod
    def _refuse_past_start(starts_at: datetime) -> None:
        if starts_at <= utcnow():
            raise StartsInThePast("An event has to start in the future.")

    def _refuse_taken_code(self, code: str, other_than: int | None = None) -> None:
        query = live_events().where(Event.code == code)
        if other_than is not None:
            query = query.where(Event.id != other_than)
        if self._session.scalars(query).first() is not None:
            raise EventCodeTaken(f'Event code "{code}" is already in use.')

    def _commit(self, code: str) -> None:
        try:
            self._session.commit()
        except IntegrityError as exc:  # lost a race for the same code
            self._session.rollback()
            raise EventCodeTaken(f'Event code "{code}" is already in use.') from exc
