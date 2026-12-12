"""Small helpers that keep the tests focused on behaviour rather than plumbing."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from itertools import count
from typing import Any

from fastapi.testclient import TestClient

from tests.conftest import ADMIN_EMAIL, ADMIN_PASSWORD

_serial = count(1)

Headers = dict[str, str]


def bearer(token: str) -> Headers:
    return {"Authorization": f"Bearer {token}"}


def sign_up(client: TestClient, *, email: str | None = None, name: str = "Mira Kapoor") -> Headers:
    """Register a fresh guest and return their auth headers."""
    email = email or f"guest{next(_serial)}@example.com"
    response = client.post(
        "/api/auth/register",
        json={"full_name": name, "email": email, "password": "opening-night"},
    )
    assert response.status_code == 201, response.text
    return bearer(response.json()["access_token"])


def sign_in_as_admin(client: TestClient) -> Headers:
    response = client.post(
        "/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD}
    )
    assert response.status_code == 200, response.text
    return bearer(response.json()["access_token"])


def problem_detail(response: Any) -> str:
    return str(response.json()["detail"])


def in_days(days: float, *, hour: int = 19, minute: int = 30) -> datetime:
    """An aware UTC instant ``days`` from now, pinned to a time of day for readability."""
    moment = datetime.now(UTC) + timedelta(days=days)
    if abs(days) >= 1:
        moment = moment.replace(hour=hour, minute=minute, second=0, microsecond=0)
    return moment


def event_payload(**overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "code": f"NCT-{next(_serial):03d}",
        "name": "Ragas After Midnight",
        "venue": "Tata Theatre, NCPA, Mumbai",
        "category": "concert",
        "starts_at": in_days(10).isoformat(),
        "price": 1250.0,
        "seats_available": 120,
        "description": "A late-night Hindustani classical set under low light.",
    }
    payload.update(overrides)
    return payload


def create_event(client: TestClient, admin: Headers, **overrides: Any) -> dict[str, Any]:
    response = client.post("/api/events", json=event_payload(**overrides), headers=admin)
    assert response.status_code == 201, response.text
    return dict(response.json())


def plant_event(app: Any, **overrides: Any) -> int:
    """Insert an event straight into the database, skipping API rules.

    The API refuses to schedule events in the past, but tests still need
    events that have already started; this is how they get them.
    """
    from decimal import Decimal

    from nocturne.catalogue.models import Event

    fields = event_payload(**overrides)
    fields["starts_at"] = datetime.fromisoformat(fields["starts_at"])
    fields["price"] = Decimal(str(fields["price"]))
    fields.setdefault("capacity", fields["seats_available"])
    with app.state.session_factory() as session:
        event = Event(**fields)
        session.add(event)
        session.commit()
        return int(event.id)


def reschedule_directly(app: Any, event_id: int, starts_at: datetime) -> None:
    """Move an event's start time without going through the API (which forbids the past)."""
    from nocturne.catalogue.models import Event

    with app.state.session_factory() as session:
        event = session.get(Event, event_id)
        assert event is not None
        event.starts_at = starts_at
        session.commit()
