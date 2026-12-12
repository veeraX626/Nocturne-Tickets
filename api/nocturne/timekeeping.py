"""The single place Nocturne asks what time it is.

Every rule about time (has the event started? can this still be cancelled?)
goes through :func:`utcnow`, so there is one aware-UTC source of truth.
"""

from __future__ import annotations

from datetime import UTC, datetime


def utcnow() -> datetime:
    return datetime.now(UTC)
