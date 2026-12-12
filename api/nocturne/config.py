"""Runtime configuration, read from ``NOCTURNE_*`` environment variables (or a .env file)."""

from __future__ import annotations

from functools import cached_property
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

DEV_ONLY_SECRET = "nocturne-development-secret-do-not-deploy"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="NOCTURNE_", env_file=".env", extra="ignore", frozen=True
    )

    database_url: str = "sqlite:///./nocturne.sqlite3"

    jwt_secret: SecretStr = SecretStr(DEV_ONLY_SECRET)
    token_ttl_minutes: int = Field(default=120, gt=0)
    bcrypt_rounds: int = Field(default=12, ge=4, le=16)

    # Comma separated list, e.g. "http://localhost:5173,https://nocturne.example".
    cors_origins: str = "http://localhost:5173"

    # How the schema is prepared on start-up:
    #   migrate  run Alembic migrations (default, what production uses)
    #   create   SQLAlchemy create_all (fast, used by the test-suite)
    #   none     assume someone else manages the schema
    schema_mode: Literal["migrate", "create", "none"] = "migrate"

    # Optional house account, created or refreshed on every start-up.
    admin_email: str | None = None
    admin_password: SecretStr | None = None
    admin_name: str = "House Manager"

    seed_demo: bool = False

    @cached_property
    def allowed_origins(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]
