"""Signed access tokens (JWT, HS256) that carry nothing but the account id."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import timedelta

import jwt

from nocturne.problems import Unauthenticated
from nocturne.timekeeping import utcnow

ALGORITHM = "HS256"


@dataclass(frozen=True, slots=True)
class IssuedToken:
    value: str
    lifetime_seconds: int


class TokenIssuer:
    def __init__(self, secret: str, ttl_minutes: int) -> None:
        self._secret = secret
        self._ttl = timedelta(minutes=ttl_minutes)

    def issue(self, account_id: int) -> IssuedToken:
        issued_at = utcnow()
        claims = {"sub": str(account_id), "iat": issued_at, "exp": issued_at + self._ttl}
        token = jwt.encode(claims, self._secret, algorithm=ALGORITHM)
        return IssuedToken(token, int(self._ttl.total_seconds()))

    def account_id_from(self, token: str) -> int:
        try:
            claims = jwt.decode(
                token, self._secret, algorithms=[ALGORITHM], options={"require": ["exp", "sub"]}
            )
            return int(claims["sub"])
        except jwt.ExpiredSignatureError as exc:
            raise Unauthenticated("Your session has expired. Please sign in again.") from exc
        except (jwt.InvalidTokenError, ValueError) as exc:
            raise Unauthenticated("The access token is not valid.") from exc
