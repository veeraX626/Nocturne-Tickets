"""The parts of the service every endpoint relies on: liveness and error shape."""

from fastapi.testclient import TestClient

PROBLEM_JSON = "application/problem+json"


def test_health_probe_reports_ok_and_database_reachability(client: TestClient) -> None:
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "reachable"}


def test_unknown_route_is_a_problem_document(client: TestClient) -> None:
    response = client.get("/api/does-not-exist")

    assert response.status_code == 404
    assert response.headers["content-type"].startswith(PROBLEM_JSON)
    body = response.json()
    assert body["status"] == 404
    assert body["title"] == "Not Found"
    assert body["type"] == "urn:nocturne:problem:not-found"


def test_malformed_json_body_is_rejected_as_a_validation_problem(client: TestClient) -> None:
    response = client.post(
        "/api/auth/login",
        content=b"{not json",
        headers={"content-type": "application/json"},
    )

    assert response.status_code == 422
    assert response.headers["content-type"].startswith(PROBLEM_JSON)
    body = response.json()
    assert body["type"] == "urn:nocturne:problem:invalid-request"
    assert isinstance(body["errors"], list)
    assert body["errors"]


def test_responses_carry_basic_security_headers(client: TestClient) -> None:
    response = client.get("/api/health")

    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["referrer-policy"] == "no-referrer"
