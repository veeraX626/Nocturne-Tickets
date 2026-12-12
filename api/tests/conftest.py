"""Shared fixtures.

Every test gets its own SQLite *file* in a temporary directory, so tests are
isolated from each other and still exercise a real on-disk database.
"""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from nocturne.config import Settings
from nocturne.main import create_app

ADMIN_EMAIL = "host@nocturne.test"
ADMIN_PASSWORD = "Backstage#2026"


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(
        database_url=f"sqlite:///{(tmp_path / 'test.sqlite3').as_posix()}",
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
