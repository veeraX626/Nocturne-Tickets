"""Slow down password guessing: a sliding window of failed sign-ins per account and client."""

from __future__ import annotations

import math
import time
from collections import deque
from collections.abc import Callable
from threading import Lock


class LoginThrottle:
    """Counts failed sign-ins per key and says how long a locked key must wait.

    Kept in process memory: enough for a single API process. Several
    processes behind a load balancer would each keep their own count, so a
    shared store (Redis, the database) would be the next step there.
    """

    def __init__(
        self, limit: int, window_seconds: int, clock: Callable[[], float] = time.monotonic
    ) -> None:
        self._limit = limit
        self._window = window_seconds
        self._clock = clock
        self._failures: dict[str, deque[float]] = {}
        self._lock = Lock()

    def _recent(self, key: str) -> deque[float]:
        cutoff = self._clock() - self._window
        failures = self._failures.get(key, deque())
        while failures and failures[0] <= cutoff:
            failures.popleft()
        if not failures:
            self._failures.pop(key, None)
        return failures

    def retry_after(self, key: str) -> int | None:
        """Seconds until ``key`` may try again, or None if it may try now."""
        with self._lock:
            failures = self._recent(key)
            if len(failures) < self._limit:
                return None
            return max(1, math.ceil(failures[0] + self._window - self._clock()))

    def record_failure(self, key: str) -> None:
        with self._lock:
            self._recent(key)
            self._failures.setdefault(key, deque()).append(self._clock())

    def reset(self, key: str) -> None:
        with self._lock:
            self._failures.pop(key, None)
