"""Application factory. ``uvicorn --factory nocturne.main:create_app`` serves it."""

from __future__ import annotations

from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from nocturne.accounts.passwords import PasswordHasher
from nocturne.accounts.router import router as accounts_router
from nocturne.accounts.service import AccountService
from nocturne.accounts.throttle import LoginThrottle
from nocturne.catalogue.router import router as catalogue_router
from nocturne.config import Settings
from nocturne.db import build_engine, build_session_factory
from nocturne.problems import install_problem_handlers
from nocturne.reservations.router import router as reservations_router
from nocturne.schema import prepare_schema
from nocturne.seeding import seed_demo_programme

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
}


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()
    engine = build_engine(settings.database_url)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        prepare_schema(engine, settings.schema_mode)
        _open_house(app, settings)
        yield
        engine.dispose()

    app = FastAPI(
        title="Nocturne API",
        version="1.0.0",
        summary="Book seats for upcoming concerts, conferences, matches and plays.",
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.engine = engine
    app.state.session_factory = build_session_factory(engine)
    app.state.login_throttle = LoginThrottle(settings.login_attempts, settings.login_window_seconds)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.middleware("http")
    async def _security_headers(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        response = await call_next(request)
        for name, value in SECURITY_HEADERS.items():
            response.headers.setdefault(name, value)
        return response

    install_problem_handlers(app)
    app.include_router(accounts_router)
    app.include_router(catalogue_router)
    app.include_router(reservations_router)

    @app.get("/api/health", tags=["service"])
    def health() -> dict[str, str]:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        return {"status": "ok", "database": "reachable"}

    return app


def _open_house(app: FastAPI, settings: Settings) -> None:
    """Start-up chores that need the schema in place: house admin and demo programme."""
    with app.state.session_factory() as session:
        if settings.admin_email and settings.admin_password:
            AccountService(session, PasswordHasher(settings.bcrypt_rounds)).ensure_house_account(
                settings.admin_email,
                settings.admin_password.get_secret_value(),
                settings.admin_name,
            )
        if settings.seed_demo:
            seed_demo_programme(session)
