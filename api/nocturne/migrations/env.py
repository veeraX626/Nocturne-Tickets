"""Alembic environment.

Runs either inside the app (``schema_mode="migrate"`` hands over an open
connection) or from the CLI (``alembic upgrade head``), in which case the URL
comes from the same ``NOCTURNE_*`` settings the app uses.
"""

from __future__ import annotations

from alembic import context
from sqlalchemy import Connection

from nocturne import models  # noqa: F401 - registers every table
from nocturne.config import Settings
from nocturne.db import Base, build_engine

target_metadata = Base.metadata


def _run(connection: Connection) -> None:
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        render_as_batch=connection.dialect.name == "sqlite",
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_online() -> None:
    connection = context.config.attributes.get("connection")
    if connection is not None:
        _run(connection)
        return
    engine = build_engine(Settings().database_url)
    with engine.connect() as fresh:
        _run(fresh)
    engine.dispose()


def run_offline() -> None:
    context.configure(
        url=Settings().database_url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


if context.is_offline_mode():
    run_offline()
else:
    run_online()
