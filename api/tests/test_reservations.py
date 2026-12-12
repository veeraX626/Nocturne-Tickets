"""Booking seats, adding seats, listing and cancelling bookings."""

from __future__ import annotations

import re
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.support import (
    Headers,
    create_event,
    event_payload,
    in_days,
    plant_event,
    reschedule_directly,
    sign_in_as_admin,
    sign_up,
)


@pytest.fixture
def admin(client: TestClient) -> Headers:
    return sign_in_as_admin(client)


@pytest.fixture
def guest(client: TestClient) -> Headers:
    return sign_up(client, email="mira@example.com", name="Mira Kapoor")


@pytest.fixture
def concert(client: TestClient, admin: Headers) -> dict:
    return create_event(client, admin, code="RAGA-01", price=1250.5, seats_available=10)


def book(client: TestClient, headers: Headers, event_id: int, tickets: object = 2):
    return client.post(f"/api/events/{event_id}/book", json={"tickets": tickets}, headers=headers)


def seats_left(client: TestClient, headers: Headers, event_id: int) -> int:
    return int(client.get(f"/api/events/{event_id}", headers=headers).json()["seats_available"])


class TestBooking:
    def test_books_tickets_and_takes_them_off_the_seats_available(
        self, client: TestClient, guest: Headers, concert: dict
    ) -> None:
        before = datetime.now(UTC)

        response = book(client, guest, concert["id"], 3)

        assert response.status_code == 201
        booking = response.json()
        assert booking["tickets"] == 3
        assert booking["unit_price"] == 1250.5
        assert booking["total_price"] == 3751.5
        assert booking["status"] == "confirmed"
        assert booking["cancelled_at"] is None
        assert booking["cancellable"] is True
        assert re.fullmatch(r"[A-Z2-9]{4}-[A-Z2-9]{4}", booking["reference"])
        assert datetime.fromisoformat(booking["booked_at"]) >= before.replace(microsecond=0)
        assert booking["event"]["id"] == concert["id"]
        assert booking["event"]["code"] == "RAGA-01"
        assert booking["event"]["name"] == concert["name"]
        assert booking["event"]["withdrawn"] is False
        assert seats_left(client, guest, concert["id"]) == 7

    def test_can_take_every_last_seat(
        self, client: TestClient, guest: Headers, concert: dict
    ) -> None:
        assert book(client, guest, concert["id"], 10).status_code == 201
        assert seats_left(client, guest, concert["id"]) == 0

    @pytest.mark.parametrize("tickets", [0, -2, 2.5, "two", None])
    def test_ticket_count_must_be_a_whole_number_of_at_least_one(
        self, client: TestClient, guest: Headers, concert: dict, tickets: object
    ) -> None:
        response = book(client, guest, concert["id"], tickets)

        assert response.status_code == 422
        assert response.json()["errors"][0]["field"] == "tickets"
        assert seats_left(client, guest, concert["id"]) == 10

    def test_a_missing_ticket_count_is_rejected(
        self, client: TestClient, guest: Headers, concert: dict
    ) -> None:
        response = client.post(f"/api/events/{concert['id']}/book", json={}, headers=guest)

        assert response.status_code == 422

    def test_cannot_book_more_tickets_than_seats_left(
        self, client: TestClient, guest: Headers, concert: dict
    ) -> None:
        response = book(client, guest, concert["id"], 11)

        assert response.status_code == 409
        assert response.json()["type"] == "urn:nocturne:problem:not-enough-seats"
        assert response.json()["detail"] == "Only 10 seats are left for RAGA-01."
        assert response.json()["seats_available"] == 10
        assert seats_left(client, guest, concert["id"]) == 10

    def test_a_sold_out_event_cannot_be_booked(
        self, client: TestClient, guest: Headers, concert: dict
    ) -> None:
        book(client, guest, concert["id"], 10)

        response = book(client, guest, concert["id"], 1)

        assert response.status_code == 409
        assert response.json()["type"] == "urn:nocturne:problem:sold-out"

    def test_an_event_that_has_started_cannot_be_booked(
        self, client: TestClient, guest: Headers, app: FastAPI
    ) -> None:
        event_id = plant_event(app, starts_at=in_days(-1 / 24).isoformat(), seats_available=50)

        response = book(client, guest, event_id, 1)

        assert response.status_code == 409
        assert response.json()["type"] == "urn:nocturne:problem:event-started"
        assert seats_left(client, guest, event_id) == 50

    def test_unknown_or_deleted_events_cannot_be_booked(
        self, client: TestClient, guest: Headers, admin: Headers, concert: dict
    ) -> None:
        client.delete(f"/api/events/{concert['id']}", headers=admin)

        assert book(client, guest, concert["id"]).status_code == 404
        assert book(client, guest, 31337).status_code == 404

    def test_booking_needs_a_token(self, client: TestClient, concert: dict) -> None:
        assert (
            client.post(f"/api/events/{concert['id']}/book", json={"tickets": 1}).status_code == 401
        )

    def test_the_price_paid_is_kept_when_the_price_changes_later(
        self, client: TestClient, guest: Headers, admin: Headers, concert: dict
    ) -> None:
        book(client, guest, concert["id"], 2)
        client.put(
            f"/api/events/{concert['id']}",
            json=event_payload(code="RAGA-01", price=9999, starts_at=concert["starts_at"]),
            headers=admin,
        )

        [booking] = client.get("/api/bookings/me", headers=guest).json()

        assert booking["unit_price"] == 1250.5
        assert booking["total_price"] == 2501.0

    def test_simultaneous_requests_never_oversell(self, client: TestClient, admin: Headers) -> None:
        event = create_event(client, admin, seats_available=5)
        guests = [sign_up(client) for _ in range(8)]

        with ThreadPoolExecutor(max_workers=8) as pool:
            results = list(pool.map(lambda h: book(client, h, event["id"], 1).status_code, guests))

        assert results.count(201) == 5
        assert results.count(409) == 3
        assert seats_left(client, admin, event["id"]) == 0


class TestAddingSeats:
    def test_admin_adds_seats(self, client: TestClient, admin: Headers, concert: dict) -> None:
        response = client.post(
            f"/api/events/{concert['id']}/add-seats", json={"seats": 50}, headers=admin
        )

        assert response.status_code == 200
        assert response.json()["seats_available"] == 60
        assert response.json()["capacity"] == 60

    def test_adding_seats_reopens_a_sold_out_event(
        self, client: TestClient, admin: Headers, guest: Headers, concert: dict
    ) -> None:
        book(client, guest, concert["id"], 10)
        client.post(f"/api/events/{concert['id']}/add-seats", json={"seats": 4}, headers=admin)

        assert book(client, guest, concert["id"], 4).status_code == 201

    @pytest.mark.parametrize("seats", [0, -3, 1.5, "lots"])
    def test_seat_count_must_be_a_positive_whole_number(
        self, client: TestClient, admin: Headers, concert: dict, seats: object
    ) -> None:
        response = client.post(
            f"/api/events/{concert['id']}/add-seats", json={"seats": seats}, headers=admin
        )

        assert response.status_code == 422
        assert seats_left(client, admin, concert["id"]) == 10

    def test_guests_cannot_add_seats(
        self, client: TestClient, guest: Headers, concert: dict
    ) -> None:
        response = client.post(
            f"/api/events/{concert['id']}/add-seats", json={"seats": 5}, headers=guest
        )

        assert response.status_code == 403

    def test_unknown_event(self, client: TestClient, admin: Headers) -> None:
        response = client.post("/api/events/777/add-seats", json={"seats": 5}, headers=admin)

        assert response.status_code == 404

    def test_no_seats_can_be_added_once_an_event_has_started(
        self, client: TestClient, admin: Headers, app: FastAPI
    ) -> None:
        event_id = plant_event(app, starts_at=in_days(-1).isoformat())

        response = client.post(
            f"/api/events/{event_id}/add-seats", json={"seats": 5}, headers=admin
        )

        assert response.status_code == 409
        assert response.json()["type"] == "urn:nocturne:problem:event-started"


class TestMyBookings:
    def test_lists_only_my_bookings_newest_first(
        self, client: TestClient, guest: Headers, admin: Headers, concert: dict
    ) -> None:
        other = create_event(client, admin, name="The Lantern Keeper")
        first = book(client, guest, concert["id"], 1).json()
        second = book(client, guest, other["id"], 2).json()
        book(client, sign_up(client), concert["id"], 4)

        response = client.get("/api/bookings/me", headers=guest)

        assert response.status_code == 200
        assert [b["id"] for b in response.json()] == [second["id"], first["id"]]

    def test_includes_cancelled_bookings(
        self, client: TestClient, guest: Headers, concert: dict
    ) -> None:
        booking = book(client, guest, concert["id"], 1).json()
        client.post(f"/api/bookings/{booking['id']}/cancel", headers=guest)

        [listed] = client.get("/api/bookings/me", headers=guest).json()

        assert listed["status"] == "cancelled"
        assert listed["cancellable"] is False

    def test_a_booking_for_a_started_event_is_no_longer_cancellable(
        self, client: TestClient, guest: Headers, app: FastAPI, concert: dict
    ) -> None:
        book(client, guest, concert["id"], 1)
        reschedule_directly(app, concert["id"], in_days(-1))

        [listed] = client.get("/api/bookings/me", headers=guest).json()

        assert listed["status"] == "confirmed"
        assert listed["cancellable"] is False

    def test_an_empty_list_for_someone_who_has_not_booked(
        self, client: TestClient, guest: Headers
    ) -> None:
        assert client.get("/api/bookings/me", headers=guest).json() == []

    def test_needs_a_token(self, client: TestClient) -> None:
        assert client.get("/api/bookings/me").status_code == 401


class TestCancelling:
    def test_cancels_my_booking_and_returns_the_seats(
        self, client: TestClient, guest: Headers, concert: dict
    ) -> None:
        booking = book(client, guest, concert["id"], 4).json()

        response = client.post(f"/api/bookings/{booking['id']}/cancel", headers=guest)

        assert response.status_code == 200
        assert response.json()["status"] == "cancelled"
        assert response.json()["cancelled_at"] is not None
        assert seats_left(client, guest, concert["id"]) == 10

    def test_someone_elses_booking_cannot_be_cancelled(
        self, client: TestClient, guest: Headers, admin: Headers, concert: dict
    ) -> None:
        booking = book(client, guest, concert["id"], 2).json()

        by_stranger = client.post(f"/api/bookings/{booking['id']}/cancel", headers=sign_up(client))
        by_admin = client.post(f"/api/bookings/{booking['id']}/cancel", headers=admin)

        assert by_stranger.status_code == 403
        assert by_admin.status_code == 403
        assert (
            by_stranger.json()["detail"] == "Only the person who made this booking can cancel it."
        )
        assert seats_left(client, guest, concert["id"]) == 8

    def test_a_booking_cannot_be_cancelled_twice(
        self, client: TestClient, guest: Headers, concert: dict
    ) -> None:
        booking = book(client, guest, concert["id"], 2).json()
        client.post(f"/api/bookings/{booking['id']}/cancel", headers=guest)

        response = client.post(f"/api/bookings/{booking['id']}/cancel", headers=guest)

        assert response.status_code == 409
        assert response.json()["type"] == "urn:nocturne:problem:already-cancelled"
        assert seats_left(client, guest, concert["id"]) == 10

    def test_cannot_cancel_once_the_event_has_started(
        self, client: TestClient, guest: Headers, app: FastAPI, concert: dict
    ) -> None:
        booking = book(client, guest, concert["id"], 2).json()
        reschedule_directly(app, concert["id"], in_days(-1 / 24))

        response = client.post(f"/api/bookings/{booking['id']}/cancel", headers=guest)

        assert response.status_code == 409
        assert response.json()["type"] == "urn:nocturne:problem:event-started"

    def test_unknown_booking(self, client: TestClient, guest: Headers) -> None:
        assert client.post("/api/bookings/4242/cancel", headers=guest).status_code == 404

    def test_needs_a_token(self, client: TestClient) -> None:
        assert client.post("/api/bookings/1/cancel").status_code == 401


class TestWithdrawingAnEventWithBookings:
    def test_its_confirmed_bookings_are_cancelled_but_still_listed(
        self, client: TestClient, guest: Headers, admin: Headers, concert: dict
    ) -> None:
        book(client, guest, concert["id"], 2)

        client.delete(f"/api/events/{concert['id']}", headers=admin)
        [listed] = client.get("/api/bookings/me", headers=guest).json()

        assert listed["status"] == "cancelled"
        assert listed["cancellable"] is False
        assert listed["event"]["withdrawn"] is True
        assert listed["event"]["name"] == concert["name"]
