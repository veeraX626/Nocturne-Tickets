"""Registering, signing in, and what a token does and does not unlock."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import jwt
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from nocturne.config import Settings
from tests.conftest import ADMIN_EMAIL, ADMIN_PASSWORD
from tests.support import bearer, sign_up


def register(client: TestClient, **overrides: str):
    payload = {"full_name": "Ishaan Mehta", "email": "ishaan@example.com", "password": "encore-123"}
    payload.update(overrides)
    return client.post("/api/auth/register", json=payload)


class TestRegistration:
    def test_creates_a_guest_and_returns_a_bearer_token(self, client: TestClient) -> None:
        response = register(client)

        assert response.status_code == 201
        body = response.json()
        assert body["token_type"] == "bearer"
        assert body["access_token"]
        assert body["expires_in"] == 120 * 60
        assert body["user"] == {
            "id": body["user"]["id"],
            "full_name": "Ishaan Mehta",
            "email": "ishaan@example.com",
            "is_admin": False,
        }

    def test_never_echoes_the_password(self, client: TestClient) -> None:
        response = register(client)

        assert "encore-123" not in response.text
        assert "password" not in response.json()["user"]

    def test_stores_email_in_lower_case_and_trims_the_name(self, client: TestClient) -> None:
        response = register(client, email="  Ishaan@Example.COM ", full_name="  Ishaan Mehta ")

        assert response.json()["user"]["email"] == "ishaan@example.com"
        assert response.json()["user"]["full_name"] == "Ishaan Mehta"

    def test_rejects_an_email_that_is_already_registered_whatever_its_case(
        self, client: TestClient
    ) -> None:
        register(client)

        response = register(client, email="ISHAAN@example.com")

        assert response.status_code == 409
        assert response.json()["type"] == "urn:nocturne:problem:email-taken"
        assert "already registered" in response.json()["detail"]

    @pytest.mark.parametrize(
        ("field", "value"),
        [
            ("email", "not-an-email"),
            ("password", "short"),
            ("full_name", "   "),
        ],
    )
    def test_rejects_invalid_details(self, client: TestClient, field: str, value: str) -> None:
        response = register(client, **{field: value})

        assert response.status_code == 422
        assert response.json()["errors"][0]["field"] == field

    def test_cannot_be_used_to_become_an_admin(self, client: TestClient) -> None:
        response = client.post(
            "/api/auth/register",
            json={
                "full_name": "Sneaky",
                "email": "sneaky@example.com",
                "password": "let-me-in-please",
                "is_admin": True,
            },
        )

        assert response.status_code == 201
        assert response.json()["user"]["is_admin"] is False


class TestLogin:
    def test_returns_a_token_for_the_right_password(self, client: TestClient) -> None:
        register(client)

        response = client.post(
            "/api/auth/login", json={"email": "Ishaan@Example.com", "password": "encore-123"}
        )

        assert response.status_code == 200
        assert response.json()["user"]["email"] == "ishaan@example.com"
        assert response.json()["access_token"]

    @pytest.mark.parametrize(
        ("email", "password"),
        [("ishaan@example.com", "wrong-password"), ("nobody@example.com", "encore-123")],
    )
    def test_gives_the_same_answer_for_a_wrong_password_or_unknown_email(
        self, client: TestClient, email: str, password: str
    ) -> None:
        register(client)

        response = client.post("/api/auth/login", json={"email": email, "password": password})

        assert response.status_code == 401
        assert response.json()["detail"] == "Email or password is incorrect."


class TestTokens:
    def test_who_am_i_returns_the_token_owner(self, client: TestClient) -> None:
        headers = sign_up(client, email="mira@example.com")

        response = client.get("/api/auth/me", headers=headers)

        assert response.status_code == 200
        assert response.json()["email"] == "mira@example.com"

    def test_protected_routes_need_a_token(self, client: TestClient) -> None:
        response = client.get("/api/auth/me")

        assert response.status_code == 401
        assert response.headers["www-authenticate"] == "Bearer"
        assert response.json()["type"] == "urn:nocturne:problem:unauthenticated"

    def test_a_tampered_token_is_refused(self, client: TestClient) -> None:
        response = client.get("/api/auth/me", headers=bearer("not.a.real-token"))

        assert response.status_code == 401

    def test_an_expired_token_is_refused(self, client: TestClient, settings: Settings) -> None:
        sign_up(client, email="late@example.com")
        expired = jwt.encode(
            {"sub": "2", "exp": datetime.now(UTC) - timedelta(minutes=1)},
            settings.jwt_secret.get_secret_value(),
            algorithm="HS256",
        )

        response = client.get("/api/auth/me", headers=bearer(expired))

        assert response.status_code == 401
        assert "expired" in response.json()["detail"]

    def test_a_token_for_a_deleted_account_is_refused(
        self, client: TestClient, settings: Settings
    ) -> None:
        ghost = jwt.encode(
            {"sub": "999", "exp": datetime.now(UTC) + timedelta(minutes=5)},
            settings.jwt_secret.get_secret_value(),
            algorithm="HS256",
        )

        response = client.get("/api/auth/me", headers=bearer(ghost))

        assert response.status_code == 401


class TestHouseAccount:
    def test_the_configured_admin_exists_after_start_up(self, client: TestClient) -> None:
        response = client.post(
            "/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD}
        )

        assert response.status_code == 200
        assert response.json()["user"]["is_admin"] is True

    def test_restarting_with_a_new_password_rotates_it(self, settings: Settings) -> None:
        from nocturne.main import create_app

        with TestClient(create_app(settings)):
            pass
        rotated = settings.model_copy(update={"admin_password": SecretStr("Rotated#Secret9")})

        with TestClient(create_app(rotated)) as client:
            old = client.post(
                "/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD}
            )
            new = client.post(
                "/api/auth/login", json={"email": ADMIN_EMAIL, "password": "Rotated#Secret9"}
            )

        assert old.status_code == 401
        assert new.status_code == 200
