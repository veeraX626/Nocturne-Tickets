"""FastAPI dependencies shared by every router: settings, sessions and the caller."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from nocturne.accounts.models import Account
from nocturne.accounts.passwords import PasswordHasher
from nocturne.accounts.throttle import LoginThrottle
from nocturne.accounts.tokens import TokenIssuer
from nocturne.config import Settings
from nocturne.db import session_scope
from nocturne.problems import Forbidden, Unauthenticated

_bearer = HTTPBearer(auto_error=False)


def get_settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


def get_session(request: Request) -> Iterator[Session]:
    yield from session_scope(request.app.state.session_factory)


def get_hasher(settings: Annotated[Settings, Depends(get_settings)]) -> PasswordHasher:
    return PasswordHasher(settings.bcrypt_rounds)


def get_token_issuer(settings: Annotated[Settings, Depends(get_settings)]) -> TokenIssuer:
    return TokenIssuer(settings.jwt_secret.get_secret_value(), settings.token_ttl_minutes)


def get_login_throttle(request: Request) -> LoginThrottle:
    throttle: LoginThrottle = request.app.state.login_throttle
    return throttle


def current_account(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
    session: Annotated[Session, Depends(get_session)],
    tokens: Annotated[TokenIssuer, Depends(get_token_issuer)],
) -> Account:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise Unauthenticated("Sign in to continue: this needs a bearer token.")
    account = session.get(Account, tokens.account_id_from(credentials.credentials))
    # Looked up on every request, so removing an account or its admin rights
    # takes effect at once rather than when the token runs out.
    if account is None:
        raise Unauthenticated("This account no longer exists.")
    return account


def admin_account(account: Annotated[Account, Depends(current_account)]) -> Account:
    if not account.is_admin:
        raise Forbidden("Only the box-office team (admins) can do that.")
    return account


DbSession = Annotated[Session, Depends(get_session)]
Caller = Annotated[Account, Depends(current_account)]
Admin = Annotated[Account, Depends(admin_account)]
