"""Small helpers that keep the tests focused on behaviour rather than plumbing."""

from __future__ import annotations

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
