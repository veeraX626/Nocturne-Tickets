"""The programme: admins schedule, edit and withdraw events; everyone signed in browses."""

from __future__ import annotations

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.support import (
    Headers,
    create_event,
    event_payload,
    in_days,
    plant_event,
    sign_in_as_admin,
    sign_up,
)


@pytest.fixture
def admin(client: TestClient) -> Headers:
    return sign_in_as_admin(client)


@pytest.fixture
def guest(client: TestClient) -> Headers:
    return sign_up(client)


class TestScheduling:
    def test_admin_adds_an_event(self, client: TestClient, admin: Headers) -> None:
        starts = in_days(14)
        response = client.post(
            "/api/events",
            json=event_payload(code="raga-01", price=1499.5, starts_at=starts.isoformat()),
            headers=admin,
        )

        assert response.status_code == 201
        body = response.json()
        assert isinstance(body["id"], int)
        assert body["code"] == "RAGA-01"
        assert body["name"] == "Ragas After Midnight"
        assert body["venue"] == "Tata Theatre, NCPA, Mumbai"
        assert body["category"] == "concert"
        assert body["price"] == 1499.5
        assert body["seats_available"] == 120
        assert body["capacity"] == 120
        assert body["starts_at"].startswith(starts.strftime("%Y-%m-%dT%H:%M"))
        assert body["starts_at"].endswith("Z")
        assert response.headers["location"] == f"/api/events/{body['id']}"

    def test_guests_cannot_add_events(self, client: TestClient, guest: Headers) -> None:
        response = client.post("/api/events", json=event_payload(), headers=guest)

        assert response.status_code == 403

    def test_anonymous_callers_cannot_add_events(self, client: TestClient) -> None:
        assert client.post("/api/events", json=event_payload()).status_code == 401

    def test_event_codes_are_unique_regardless_of_case(
        self, client: TestClient, admin: Headers
    ) -> None:
        create_event(client, admin, code="JAZZ-24")

        response = client.post("/api/events", json=event_payload(code="jazz-24"), headers=admin)

        assert response.status_code == 409
        assert response.json()["type"] == "urn:nocturne:problem:event-code-taken"
        assert response.json()["detail"] == 'Event code "JAZZ-24" is already in use.'

    @pytest.mark.parametrize(
        ("field", "value"),
        [
            ("code", "x"),
            ("code", "has space"),
            ("name", ""),
            ("venue", " "),
            ("category", "opera-on-ice"),
            ("price", -1),
            ("price", 10.555),
            ("seats_available", -5),
            ("seats_available", 2.5),
            ("starts_at", "2031-01-01T19:00:00"),  # no time zone
        ],
    )
    def test_rejects_invalid_fields(
        self, client: TestClient, admin: Headers, field: str, value: object
    ) -> None:
        response = client.post("/api/events", json=event_payload(**{field: value}), headers=admin)

        assert response.status_code == 422
        assert response.json()["errors"][0]["field"] == field

    def test_rejects_an_event_that_would_already_have_started(
        self, client: TestClient, admin: Headers
    ) -> None:
        response = client.post(
            "/api/events", json=event_payload(starts_at=in_days(-1).isoformat()), headers=admin
        )

        assert response.status_code == 422
        assert response.json()["type"] == "urn:nocturne:problem:starts-in-the-past"


class TestBrowsing:
    def test_lists_upcoming_events_soonest_first(
        self, client: TestClient, admin: Headers, guest: Headers, app: FastAPI
    ) -> None:
        later = create_event(client, admin, name="Later", starts_at=in_days(30).isoformat())
        sooner = create_event(client, admin, name="Sooner", starts_at=in_days(2).isoformat())
        plant_event(app, name="Already happened", starts_at=in_days(-3).isoformat())

        response = client.get("/api/events", headers=guest)

        assert response.status_code == 200
        assert [e["id"] for e in response.json()] == [sooner["id"], later["id"]]

    def test_an_event_that_started_a_minute_ago_is_no_longer_upcoming(
        self, client: TestClient, guest: Headers, app: FastAPI
    ) -> None:
        plant_event(app, starts_at=in_days(-1 / 1440).isoformat())

        assert client.get("/api/events", headers=guest).json() == []

    def test_admins_can_include_past_events(
        self, client: TestClient, admin: Headers, guest: Headers, app: FastAPI
    ) -> None:
        plant_event(app, name="Archive night", starts_at=in_days(-3).isoformat())

        as_admin = client.get("/api/events", params={"include_past": True}, headers=admin)
        as_guest = client.get("/api/events", params={"include_past": True}, headers=guest)

        assert [e["name"] for e in as_admin.json()] == ["Archive night"]
        assert as_guest.json() == []

    def test_browsing_needs_a_token(self, client: TestClient) -> None:
        assert client.get("/api/events").status_code == 401

    def test_fetches_one_event(self, client: TestClient, admin: Headers, guest: Headers) -> None:
        event = create_event(client, admin)

        response = client.get(f"/api/events/{event['id']}", headers=guest)

        assert response.status_code == 200
        assert response.json() == event

    def test_unknown_event_is_not_found(self, client: TestClient, guest: Headers) -> None:
        response = client.get("/api/events/9999", headers=guest)

        assert response.status_code == 404
        assert response.json()["detail"] == "There is no event with id 9999."


class TestEditing:
    def test_admin_replaces_an_events_details(self, client: TestClient, admin: Headers) -> None:
        event = create_event(client, admin, code="OLD-1")
        changes = event_payload(
            code="new-1", name="Ragas Before Dawn", price=1800, category="theatre"
        )

        response = client.put(f"/api/events/{event['id']}", json=changes, headers=admin)

        assert response.status_code == 200
        body = response.json()
        assert body["code"] == "NEW-1"
        assert body["name"] == "Ragas Before Dawn"
        assert body["price"] == 1800
        assert body["category"] == "theatre"

    def test_seat_counts_are_not_changed_by_an_edit(
        self, client: TestClient, admin: Headers
    ) -> None:
        event = create_event(client, admin, seats_available=50)

        response = client.put(
            f"/api/events/{event['id']}", json=event_payload(seats_available=5000), headers=admin
        )

        assert response.json()["seats_available"] == 50
        assert response.json()["capacity"] == 50

    def test_keeping_its_own_code_is_fine(self, client: TestClient, admin: Headers) -> None:
        event = create_event(client, admin, code="SAME-1")

        response = client.put(
            f"/api/events/{event['id']}", json=event_payload(code="same-1"), headers=admin
        )

        assert response.status_code == 200

    def test_taking_another_events_code_is_rejected(
        self, client: TestClient, admin: Headers
    ) -> None:
        create_event(client, admin, code="TAKEN-1")
        event = create_event(client, admin, code="MINE-1")

        response = client.put(
            f"/api/events/{event['id']}", json=event_payload(code="TAKEN-1"), headers=admin
        )

        assert response.status_code == 409
        assert client.get(f"/api/events/{event['id']}", headers=admin).json()["code"] == "MINE-1"

    def test_a_started_event_can_be_renamed_without_moving_its_date(
        self, client: TestClient, admin: Headers, app: FastAPI
    ) -> None:
        started = in_days(-2)
        event_id = plant_event(app, code="PAST-1", starts_at=started.isoformat())

        response = client.put(
            f"/api/events/{event_id}",
            json=event_payload(code="PAST-1", name="Renamed", starts_at=started.isoformat()),
            headers=admin,
        )

        assert response.status_code == 200
        assert response.json()["name"] == "Renamed"

    def test_moving_an_event_into_the_past_is_rejected(
        self, client: TestClient, admin: Headers
    ) -> None:
        event = create_event(client, admin)

        response = client.put(
            f"/api/events/{event['id']}",
            json=event_payload(starts_at=in_days(-1).isoformat()),
            headers=admin,
        )

        assert response.status_code == 422

    def test_guests_cannot_edit(self, client: TestClient, admin: Headers, guest: Headers) -> None:
        event = create_event(client, admin)

        response = client.put(f"/api/events/{event['id']}", json=event_payload(), headers=guest)

        assert response.status_code == 403

    def test_editing_an_unknown_event_is_not_found(
        self, client: TestClient, admin: Headers
    ) -> None:
        assert client.put("/api/events/404", json=event_payload(), headers=admin).status_code == 404


class TestWithdrawing:
    def test_admin_deletes_an_event_and_it_disappears(
        self, client: TestClient, admin: Headers
    ) -> None:
        event = create_event(client, admin)

        response = client.delete(f"/api/events/{event['id']}", headers=admin)

        assert response.status_code == 204
        assert client.get(f"/api/events/{event['id']}", headers=admin).status_code == 404
        assert client.get("/api/events", headers=admin).json() == []

    def test_a_deleted_events_code_can_be_used_again(
        self, client: TestClient, admin: Headers
    ) -> None:
        event = create_event(client, admin, code="AGAIN-1")
        client.delete(f"/api/events/{event['id']}", headers=admin)

        response = client.post("/api/events", json=event_payload(code="AGAIN-1"), headers=admin)

        assert response.status_code == 201

    def test_guests_cannot_delete(self, client: TestClient, admin: Headers, guest: Headers) -> None:
        event = create_event(client, admin)

        assert client.delete(f"/api/events/{event['id']}", headers=guest).status_code == 403

    def test_deleting_twice_is_not_found(self, client: TestClient, admin: Headers) -> None:
        event = create_event(client, admin)
        client.delete(f"/api/events/{event['id']}", headers=admin)

        assert client.delete(f"/api/events/{event['id']}", headers=admin).status_code == 404
