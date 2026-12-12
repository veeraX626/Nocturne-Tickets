"""Getting the database schema in place at start-up."""

from __future__ import annotations

from pathlib import Path
from typing import Literal

from sqlalchemy import Engine

from nocturne import models  # noqa: F401 - registers every table on Base.metadata
from nocturne.db import Base

MIGRATIONS_DIR = Path(__file__).parent / "migrations"


def prepare_schema(engine: Engine, mode: Literal["migrate", "create", "none"]) -> None:
    if mode == "create":
        Base.metadata.create_all(engine)
    elif mode == "migrate":
        upgrade_to_head(engine)


def upgrade_to_head(engine: Engine) -> None:
    # Imported lazily: Alembic is only needed when migrations actually run.
    from alembic import command
    from alembic.config import Config

    config = Config()
    config.set_main_option("script_location", str(MIGRATIONS_DIR))
    with engine.begin() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "head")
