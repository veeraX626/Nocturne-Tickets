"""Shared fixtures.

By default every test gets its own SQLite *file* in a temporary directory, so
tests are isolated and still exercise a real on-disk database.

Set ``NOCTURNE_TEST_DATABASE_URL`` (CI does, with a PostgreSQL service) to run
the same suite against another database; the schema is dropped and rebuilt
around every test.
"""

from __future__ import annotations

import os
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from nocturne import models  # noqa: F401 - every table on Base.metadata
from nocturne.config import Settings
from nocturne.db import Base
from nocturne.main import create_app

ADMIN_EMAIL = "host@nocturne.app"
ADMIN_PASSWORD = "Backstage#2026"


EXTERNAL_DB = os.environ.get("NOCTURNE_TEST_DATABASE_URL") or None


def _wipe(url: str) -> None:
    engine = create_engine(url)
    Base.metadata.drop_all(engine)
    with engine.begin() as connection:
        connection.execute(text("DROP TABLE IF EXISTS alembic_version"))
    engine.dispose()


@pytest.fixture
def database_url(tmp_path: Path) -> Iterator[str]:
    if EXTERNAL_DB is None:
        yield f"sqlite:///{(tmp_path / 'test.sqlite3').as_posix()}"
        return
    _wipe(EXTERNAL_DB)
    yield EXTERNAL_DB
    _wipe(EXTERNAL_DB)


@pytest.fixture
def settings(database_url: str) -> Settings:
    return Settings(
        database_url=database_url,
        jwt_secret="test-secret-that-is-long-enough-for-hs256",
        schema_mode="create",
        bcrypt_rounds=4,
        seed_demo=False,
        admin_email=ADMIN_EMAIL,
        admin_password=ADMIN_PASSWORD,
        admin_name="House Manager",
    )


@pytest.fixture
def app(settings: Settings) -> FastAPI:
    return create_app(settings)


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client
