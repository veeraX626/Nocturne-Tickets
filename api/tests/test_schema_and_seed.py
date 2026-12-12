"""Production start-up path: Alembic migrations and the optional demo programme."""

from __future__ import annotations

from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect

from nocturne import models  # noqa: F401 - load every table
from nocturne.config import Settings
from nocturne.db import Base
from nocturne.main import create_app
from tests.support import sign_in_as_admin, sign_up


def test_migrations_build_the_same_schema_as_the_models(settings: Settings) -> None:
    migrated = settings.model_copy(update={"schema_mode": "migrate"})
    with TestClient(create_app(migrated)):
        pass

    engine = create_engine(settings.database_url)
    with engine.connect() as connection:
        drift = compare_metadata(MigrationContext.configure(connection), Base.metadata)
        tables = set(inspect(connection).get_table_names())
    engine.dispose()

    assert drift == []
    assert {"accounts", "events", "bookings", "alembic_version"} <= tables


def test_a_migrated_database_serves_the_whole_flow(settings: Settings) -> None:
    migrated = settings.model_copy(update={"schema_mode": "migrate", "seed_demo": True})

    with TestClient(create_app(migrated)) as client:
        guest = sign_up(client)
        [first, *_] = client.get("/api/events", headers=guest).json()
        booked = client.post(f"/api/events/{first['id']}/book", json={"tickets": 1}, headers=guest)

    assert booked.status_code == 201


def test_migrating_twice_is_harmless(settings: Settings) -> None:
    migrated = settings.model_copy(update={"schema_mode": "migrate"})
    for _ in range(2):
        with TestClient(create_app(migrated)) as client:
            assert client.get("/api/health").status_code == 200


def test_demo_programme_is_loaded_once_and_only_into_an_empty_catalogue(
    settings: Settings,
) -> None:
    demo = settings.model_copy(update={"seed_demo": True})

    with TestClient(create_app(demo)) as client:
        first = client.get("/api/events", headers=sign_in_as_admin(client)).json()
    with TestClient(create_app(demo)) as client:
        second = client.get("/api/events", headers=sign_in_as_admin(client)).json()

    assert len(first) >= 8
    assert len(second) == len(first)
    categories = {event["category"] for event in first}
    assert categories == {"concert", "conference", "sports", "theatre", "workshop", "festival"}
    assert any(event["seats_available"] == 0 for event in first), "one demo event is sold out"
    assert len({event["code"] for event in first}) == len(first)


def test_no_demo_programme_unless_asked(client: TestClient) -> None:
    assert client.get("/api/events", headers=sign_in_as_admin(client)).json() == []
