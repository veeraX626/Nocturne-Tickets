"""Hardening: login throttling and refusing the development signing key in production."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from nocturne.accounts.throttle import LoginThrottle
from nocturne.config import DEV_ONLY_SECRET, Settings
from nocturne.main import create_app

GUEST = {"full_name": "Ishaan Rao", "email": "ishaan@example.com", "password": "encore-123"}


def login(client: TestClient, email: str, password: str):
    return client.post("/api/auth/login", json={"email": email, "password": password})


@pytest.fixture
def strict_client(settings: Settings):
    with TestClient(create_app(settings.model_copy(update={"login_attempts": 3}))) as client:
        client.post("/api/auth/register", json=GUEST)
        yield client


class TestLoginThrottle:
    def test_locks_an_account_out_after_too_many_wrong_passwords(self, strict_client) -> None:
        for _ in range(3):
            assert login(strict_client, GUEST["email"], "wrong-password").status_code == 401

        response = login(strict_client, GUEST["email"], GUEST["password"])

        assert response.status_code == 429
        assert response.json()["type"] == "urn:nocturne:problem:too-many-attempts"
        assert int(response.headers["Retry-After"]) > 0
        assert response.json()["detail"].endswith("Try again in 15 minutes.")

    def test_counts_attempts_per_account_whatever_the_case_of_the_email(
        self, strict_client
    ) -> None:
        for _ in range(3):
            login(strict_client, "ISHAAN@example.com", "wrong-password")

        assert login(strict_client, "ishaan@example.com", GUEST["password"]).status_code == 429
        assert login(strict_client, "someone-else@example.com", "x-password").status_code == 401

    def test_a_successful_sign_in_clears_the_count(self, strict_client) -> None:
        login(strict_client, GUEST["email"], "wrong-password")
        login(strict_client, GUEST["email"], "wrong-password")
        assert login(strict_client, GUEST["email"], GUEST["password"]).status_code == 200

        login(strict_client, GUEST["email"], "wrong-password")

        assert login(strict_client, GUEST["email"], GUEST["password"]).status_code == 200

    def test_the_lock_lifts_when_the_window_has_passed(self) -> None:
        now = [1_000.0]
        throttle = LoginThrottle(limit=2, window_seconds=60, clock=lambda: now[0])
        throttle.record_failure("key")
        throttle.record_failure("key")
        assert throttle.retry_after("key") == 60

        now[0] += 59
        assert throttle.retry_after("key") == 1

        now[0] += 1
        assert throttle.retry_after("key") is None


class TestSigningKey:
    def test_the_development_key_is_refused_outside_local_sqlite(self) -> None:
        with pytest.raises(ValidationError, match="NOCTURNE_JWT_SECRET"):
            Settings(database_url="postgresql+psycopg://user:pass@db/nocturne", _env_file=None)

    def test_the_development_key_is_allowed_for_a_local_sqlite_file(self) -> None:
        settings = Settings(database_url="sqlite:///./local.sqlite3", _env_file=None)
        assert settings.jwt_secret.get_secret_value() == DEV_ONLY_SECRET
