"""Moving seats in and out of an event, safely under concurrency.

Each change is one guarded ``UPDATE ... WHERE`` that only succeeds if the
rule still holds at the moment the row is written. Reading the event first
and then writing ("check, then act") could let two guests buy the last seat;
a guarded update cannot, on SQLite or PostgreSQL.
"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import update
from sqlalchemy.orm import Session

from nocturne.catalogue.models import Event


def take(session: Session, event_id: int, seats: int, now: datetime) -> bool:
    """Hold ``seats`` if that many are left and the event has not started."""
    statement = (
        update(Event)
        .where(
            Event.id == event_id,
            Event.withdrawn_at.is_(None),
            Event.starts_at > now,
            Event.seats_available >= seats,
        )
        .values(seats_available=Event.seats_available - seats)
        .execution_options(synchronize_session="fetch")
    )
    return session.execute(statement).rowcount == 1  # type: ignore[attr-defined, no-any-return]


def give_back(session: Session, event_id: int, seats: int) -> None:
    statement = (
        update(Event)
        .where(Event.id == event_id)
        .values(seats_available=Event.seats_available + seats)
        .execution_options(synchronize_session="fetch")
    )
    session.execute(statement)


def add(session: Session, event_id: int, seats: int, now: datetime) -> bool:
    """Grow the event by ``seats``; refused once it has started."""
    statement = (
        update(Event)
        .where(Event.id == event_id, Event.withdrawn_at.is_(None), Event.starts_at > now)
        .values(
            seats_available=Event.seats_available + seats,
            capacity=Event.capacity + seats,
        )
        .execution_options(synchronize_session="fetch")
    )
    return session.execute(statement).rowcount == 1  # type: ignore[attr-defined, no-any-return]
