"""Reading booking records: one booking for its owner, and the box office's overview."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from tests.support import Headers, create_event, sign_in_as_admin, sign_up


@pytest.fixture
def admin(client: TestClient) -> Headers:
    return sign_in_as_admin(client)


def book(client: TestClient, headers: Headers, event_id: int, tickets: int = 2) -> dict:
    response = client.post(
        f"/api/events/{event_id}/book", json={"tickets": tickets}, headers=headers
    )
    assert response.status_code == 201, response.text
    return response.json()


class TestReadingOneBooking:
    def test_the_guest_who_made_it_can_read_it(self, client: TestClient, admin: Headers) -> None:
        event = create_event(client, admin)
        mira = sign_up(client)
        made = book(client, mira, event["id"], 3)

        response = client.get(f"/api/bookings/{made['id']}", headers=mira)

        assert response.status_code == 200
        assert response.json()["reference"] == made["reference"]
        assert response.json()["tickets"] == 3
        assert response.json()["event"]["code"] == event["code"]

    def test_another_guest_is_told_it_does_not_exist(
        self, client: TestClient, admin: Headers
    ) -> None:
        event = create_event(client, admin)
        made = book(client, sign_up(client), event["id"])

        response = client.get(f"/api/bookings/{made['id']}", headers=sign_up(client))

        assert response.status_code == 404
        assert response.json()["detail"] == f"There is no booking with id {made['id']}."

    def test_the_box_office_can_read_any_booking(self, client: TestClient, admin: Headers) -> None:
        event = create_event(client, admin)
        made = book(client, sign_up(client, name="Ravi Shah"), event["id"])

        response = client.get(f"/api/bookings/{made['id']}", headers=admin)

        assert response.status_code == 200
        assert response.json()["reference"] == made["reference"]

    def test_unknown_booking_and_missing_token(self, client: TestClient) -> None:
        assert client.get("/api/bookings/999", headers=sign_up(client)).status_code == 404
        assert client.get("/api/bookings/1").status_code == 401


class TestBookingOverview:
    def test_only_the_box_office_can_see_everyone_s_bookings(self, client: TestClient) -> None:
        assert client.get("/api/bookings", headers=sign_up(client)).status_code == 403
        assert client.get("/api/bookings").status_code == 401

    def test_lists_every_booking_newest_first_with_who_made_it(
        self, client: TestClient, admin: Headers
    ) -> None:
        event = create_event(client, admin, price=500)
        first = book(
            client, sign_up(client, email="mira@example.com", name="Mira Kapoor"), event["id"], 2
        )
        second = book(
            client, sign_up(client, email="ravi@example.com", name="Ravi Shah"), event["id"], 1
        )

        body = client.get("/api/bookings", headers=admin).json()

        assert body["total"] == 2
        assert [b["reference"] for b in body["items"]] == [second["reference"], first["reference"]]
        assert body["items"][1]["guest"] == {
            "id": body["items"][1]["guest"]["id"],
            "full_name": "Mira Kapoor",
            "email": "mira@example.com",
        }
        assert body["items"][1]["total_price"] == 1000
        assert "password" not in str(body).lower()

    def test_filters_by_event_status_and_text(self, client: TestClient, admin: Headers) -> None:
        jazz = create_event(client, admin, code="JAZZ-1", name="Monsoon Jazz")
        play = create_event(client, admin, code="PLAY-1", name="The Lantern Keeper")
        mira = sign_up(client, email="mira@example.com", name="Mira Kapoor")
        ravi = sign_up(client, email="ravi@example.com", name="Ravi Shah")
        kept = book(client, mira, jazz["id"])
        dropped = book(client, ravi, jazz["id"])
        other = book(client, ravi, play["id"])
        client.post(f"/api/bookings/{dropped['id']}/cancel", headers=ravi)

        def refs(**query: object) -> list[str]:
            response = client.get("/api/bookings", params=query, headers=admin)
            assert response.status_code == 200, response.text
            return sorted(b["reference"] for b in response.json()["items"])

        assert refs(event_id=jazz["id"]) == sorted([kept["reference"], dropped["reference"]])
        assert refs(status="cancelled") == [dropped["reference"]]
        assert refs(q="RAVI@") == sorted([dropped["reference"], other["reference"]])
        assert refs(q="kapoor") == [kept["reference"]]
        assert refs(q=other["reference"].lower()) == [other["reference"]]

    def test_pages_through_the_list(self, client: TestClient, admin: Headers) -> None:
        event = create_event(client, admin, seats_available=50)
        guest = sign_up(client)
        made = [book(client, guest, event["id"], 1)["reference"] for _ in range(5)]

        page = client.get("/api/bookings", params={"limit": 2, "offset": 2}, headers=admin).json()

        assert page["total"] == 5
        assert (page["limit"], page["offset"]) == (2, 2)
        assert [b["reference"] for b in page["items"]] == list(reversed(made))[2:4]

    @pytest.mark.parametrize(
        "query", [{"limit": 0}, {"limit": 101}, {"offset": -1}, {"status": "lost"}]
    )
    def test_rejects_bad_paging_and_filters(
        self, client: TestClient, admin: Headers, query: dict
    ) -> None:
        assert client.get("/api/bookings", params=query, headers=admin).status_code == 422


class TestOverselling:
    def test_a_hundred_guests_racing_for_ten_seats_get_exactly_ten(
        self, client: TestClient, admin: Headers
    ) -> None:
        event = create_event(client, admin, seats_available=10)
        guests = [sign_up(client) for _ in range(100)]

        def attempt(headers: Headers) -> int:
            response = client.post(
                f"/api/events/{event['id']}/book", json={"tickets": 1}, headers=headers
            )
            return response.status_code

        with ThreadPoolExecutor(max_workers=32) as pool:
            results = list(pool.map(attempt, guests))

        assert results.count(201) == 10
        assert results.count(409) == 90
        assert (
            client.get(f"/api/events/{event['id']}", headers=admin).json()["seats_available"] == 0
        )
        overview = client.get(
            "/api/bookings", params={"event_id": event["id"]}, headers=admin
        ).json()
        assert overview["total"] == 10
        assert sum(b["tickets"] for b in overview["items"]) == 10
