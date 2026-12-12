"""Password hashing with bcrypt.

bcrypt only looks at the first 72 bytes of its input, so long passphrases are
first condensed with SHA-256 (base64, 44 bytes). Every character then counts.
"""

from __future__ import annotations

import base64
import hashlib

import bcrypt


class PasswordHasher:
    def __init__(self, rounds: int) -> None:
        self._rounds = rounds

    @staticmethod
    def _condense(password: str) -> bytes:
        return base64.b64encode(hashlib.sha256(password.encode("utf-8")).digest())

    def hash(self, password: str) -> str:
        salt = bcrypt.gensalt(rounds=self._rounds)
        return bcrypt.hashpw(self._condense(password), salt).decode("ascii")

    def verify(self, password: str, hashed: str) -> bool:
        return bcrypt.checkpw(self._condense(password), hashed.encode("ascii"))
