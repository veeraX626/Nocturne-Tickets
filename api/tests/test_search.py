"""Finding events by name, venue, category, dates and price."""

from __future__ import annotations

from datetime import timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.support import Headers, create_event, in_days, plant_event, sign_in_as_admin


@pytest.fixture
def admin(client: TestClient) -> Headers:
    return sign_in_as_admin(client)


@pytest.fixture
def programme(client: TestClient, admin: Headers) -> dict[str, dict]:
    """A small, varied programme to search over."""
    return {
        "ragas": create_event(
            client,
            admin,
            name="Ragas After Midnight",
            venue="Tata Theatre, Mumbai",
            category="concert",
            price=1250,
            starts_at=in_days(5).isoformat(),
        ),
        "pycon": create_event(
            client,
            admin,
            name="Build Small, Ship Often",
            venue="Jio World Centre, Mumbai",
            category="conference",
            price=4999,
            starts_at=in_days(20).isoformat(),
        ),
        "derby": create_event(
            client,
            admin,
            name="West Zone v South Zone",
            venue="Wankhede Stadium, Mumbai",
            category="sports",
            price=600,
            starts_at=in_days(12).isoformat(),
        ),
        "lantern": create_event(
            client,
            admin,
            name="The Lantern Keeper",
            venue="Ranga Shankara, Bengaluru",
            category="theatre",
            price=450,
            starts_at=in_days(40).isoformat(),
        ),
        "rann": create_event(
            client,
            admin,
            name="Full Moon over the Rann",
            venue="Dhordo, Kutch",
            category="festival",
            price=0,
            starts_at=in_days(60).isoformat(),
        ),
    }


def names(response) -> list[str]:
    assert response.status_code == 200, response.text
    return [event["name"] for event in response.json()]


def search(client: TestClient, headers: Headers, **params):
    return client.get("/api/events/search", params=params, headers=headers)


@pytest.mark.usefixtures("programme")
class TestSearch:
    def test_without_criteria_returns_the_whole_upcoming_programme(
        self, client: TestClient, admin: Headers
    ) -> None:
        assert len(names(search(client, admin))) == 5

    def test_by_part_of_the_name_ignoring_case(self, client: TestClient, admin: Headers) -> None:
        assert names(search(client, admin, name="RAGAS")) == ["Ragas After Midnight"]

    def test_by_part_of_the_venue(self, client: TestClient, admin: Headers) -> None:
        assert names(search(client, admin, venue="mumbai")) == [
            "Ragas After Midnight",
            "West Zone v South Zone",
            "Build Small, Ship Often",
        ]

    def test_by_one_category(self, client: TestClient, admin: Headers) -> None:
        assert names(search(client, admin, category="theatre")) == ["The Lantern Keeper"]

    def test_by_several_categories(self, client: TestClient, admin: Headers) -> None:
        response = search(client, admin, category=["sports", "festival"])

        assert names(response) == ["West Zone v South Zone", "Full Moon over the Rann"]

    def test_unknown_category_is_a_validation_problem(
        self, client: TestClient, admin: Headers
    ) -> None:
        response = search(client, admin, category="karaoke")

        assert response.status_code == 422
        assert response.json()["errors"][0]["field"].startswith("category")

    def test_by_a_date_range(self, client: TestClient, admin: Headers) -> None:
        response = search(
            client,
            admin,
            date_from=in_days(10).isoformat(),
            date_to=in_days(25).isoformat(),
        )

        assert names(response) == ["West Zone v South Zone", "Build Small, Ship Often"]

    def test_a_bare_date_covers_that_whole_day(self, client: TestClient, admin: Headers) -> None:
        day = in_days(12).date().isoformat()

        assert names(search(client, admin, date_from=day, date_to=day)) == [
            "West Zone v South Zone"
        ]

    def test_by_a_price_range_inclusive(self, client: TestClient, admin: Headers) -> None:
        response = search(client, admin, price_min=450, price_max=1250)

        assert names(response) == [
            "Ragas After Midnight",
            "West Zone v South Zone",
            "The Lantern Keeper",
        ]

    def test_free_events_match_a_zero_maximum(self, client: TestClient, admin: Headers) -> None:
        assert names(search(client, admin, price_max=0)) == ["Full Moon over the Rann"]

    def test_criteria_combine(self, client: TestClient, admin: Headers) -> None:
        response = search(client, admin, venue="mumbai", price_max=1000, category="sports")

        assert names(response) == ["West Zone v South Zone"]

    def test_free_text_matches_name_venue_or_code(
        self, client: TestClient, admin: Headers, programme: dict[str, dict]
    ) -> None:
        code = programme["lantern"]["code"]

        assert names(search(client, admin, q="kutch")) == ["Full Moon over the Rann"]
        assert names(search(client, admin, q=code.lower())) == ["The Lantern Keeper"]

    def test_nothing_matching_is_an_empty_list(self, client: TestClient, admin: Headers) -> None:
        assert names(search(client, admin, name="opera on ice")) == []

    def test_a_backwards_price_range_is_rejected(self, client: TestClient, admin: Headers) -> None:
        response = search(client, admin, price_min=900, price_max=100)

        assert response.status_code == 422
        assert "price_min" in response.json()["detail"]

    def test_a_backwards_date_range_is_rejected(self, client: TestClient, admin: Headers) -> None:
        start = in_days(30)
        response = search(
            client,
            admin,
            date_from=start.isoformat(),
            date_to=(start - timedelta(days=2)).isoformat(),
        )

        assert response.status_code == 422

    def test_past_and_deleted_events_are_never_found(
        self, client: TestClient, admin: Headers, app: FastAPI, programme: dict[str, dict]
    ) -> None:
        plant_event(app, name="Ragas of Last Year", starts_at=in_days(-30).isoformat())
        client.delete(f"/api/events/{programme['ragas']['id']}", headers=admin)

        assert names(search(client, admin, name="ragas")) == []

    def test_search_needs_a_token(self, client: TestClient) -> None:
        assert client.get("/api/events/search").status_code == 401
