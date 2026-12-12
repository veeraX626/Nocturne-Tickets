"""Error responses as RFC 9457 "problem details" (``application/problem+json``).

Domain code raises :class:`Problem` subclasses and never touches HTTP; the
handlers registered by :func:`install_problem_handlers` turn them into responses.
"""

from __future__ import annotations

from collections.abc import Mapping
from http import HTTPStatus
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

MEDIA_TYPE = "application/problem+json"


class Problem(Exception):  # noqa: N818 - "problem" is the RFC 9457 term
    """A failure the client can act on. Subclasses fix the status and slug."""

    status: int = 400
    slug: str = "bad-request"

    def __init__(self, detail: str, **extensions: Any) -> None:
        super().__init__(detail)
        self.detail = detail
        self.extensions = extensions
        self.headers: dict[str, str] = {}


class NotFound(Problem):
    status, slug = 404, "not-found"


class Unauthenticated(Problem):
    status, slug = 401, "unauthenticated"


class Forbidden(Problem):
    status, slug = 403, "forbidden"


class Conflict(Problem):
    """The request is well formed but clashes with the current state of things."""

    status, slug = 409, "conflict"


class InvalidRequest(Problem):
    status, slug = 422, "invalid-request"


class TooManyAttempts(Problem):
    status, slug = 429, "too-many-attempts"

    def __init__(self, detail: str, retry_after: int) -> None:
        super().__init__(detail, retry_after=retry_after)
        self.headers = {"Retry-After": str(retry_after)}


def problem_response(
    status: int,
    slug: str,
    detail: str,
    headers: Mapping[str, str] | None = None,
    **extra: Any,
) -> JSONResponse:
    body: dict[str, Any] = {
        "type": f"urn:nocturne:problem:{slug}",
        "title": HTTPStatus(status).phrase,
        "status": status,
        "detail": detail,
        **extra,
    }
    return JSONResponse(
        body, status_code=status, media_type=MEDIA_TYPE, headers=dict(headers or {})
    )


def _slug_for_status(status: int) -> str:
    return HTTPStatus(status).phrase.lower().replace(" ", "-").replace("'", "")


def _field_path(location: tuple[Any, ...]) -> str:
    # Drop the leading "body"/"query"/"path" so clients see the field they sent.
    parts = [str(part) for part in location[1:]] or [str(part) for part in location]
    return ".".join(parts)


def install_problem_handlers(app: FastAPI) -> None:
    @app.exception_handler(Problem)
    async def _domain_problem(_request: Request, exc: Problem) -> JSONResponse:
        headers = {"WWW-Authenticate": "Bearer"} if exc.status == 401 else {}
        return problem_response(
            exc.status, exc.slug, exc.detail, {**headers, **exc.headers}, **exc.extensions
        )

    @app.exception_handler(RequestValidationError)
    async def _invalid_request(_request: Request, exc: RequestValidationError) -> JSONResponse:
        errors = [
            {
                "field": _field_path(tuple(err.get("loc", ()))),
                "message": str(err.get("msg", "")).removeprefix("Value error, "),
            }
            for err in exc.errors()
        ]
        first = errors[0] if errors else {"field": "", "message": "Invalid request"}
        detail = f"{first['field']}: {first['message']}" if first["field"] else first["message"]
        return problem_response(422, InvalidRequest.slug, detail, errors=errors)

    @app.exception_handler(StarletteHTTPException)
    async def _http_error(_request: Request, exc: StarletteHTTPException) -> JSONResponse:
        detail = exc.detail if isinstance(exc.detail, str) else HTTPStatus(exc.status_code).phrase
        return problem_response(
            exc.status_code, _slug_for_status(exc.status_code), detail, exc.headers
        )
