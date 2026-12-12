from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Request, status

from nocturne.accounts.models import Account
from nocturne.accounts.passwords import PasswordHasher
from nocturne.accounts.schemas import Credentials, PublicAccount, Registration, Session
from nocturne.accounts.service import AccountService
from nocturne.accounts.throttle import LoginThrottle
from nocturne.accounts.tokens import TokenIssuer
from nocturne.deps import Caller, DbSession, get_hasher, get_login_throttle, get_token_issuer
from nocturne.problems import TooManyAttempts, Unauthenticated

router = APIRouter(prefix="/api/auth", tags=["accounts"])

Hasher = Annotated[PasswordHasher, Depends(get_hasher)]
Tokens = Annotated[TokenIssuer, Depends(get_token_issuer)]
Throttle = Annotated[LoginThrottle, Depends(get_login_throttle)]


def _session_for(account: Account, tokens: TokenIssuer) -> Session:
    token = tokens.issue(account.id)
    return Session(
        access_token=token.value,
        expires_in=token.lifetime_seconds,
        user=PublicAccount.model_validate(account),
    )


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: Registration, db: DbSession, hasher: Hasher, tokens: Tokens) -> Session:
    account = AccountService(db, hasher).register(
        payload.full_name, str(payload.email), payload.password
    )
    return _session_for(account, tokens)


@router.post("/login")
def login(
    payload: Credentials,
    request: Request,
    db: DbSession,
    hasher: Hasher,
    tokens: Tokens,
    throttle: Throttle,
) -> Session:
    # Counted per account *and* client, so one guesser cannot lock everyone out of an account.
    client = request.client.host if request.client else "unknown"
    key = f"{client}|{str(payload.email).lower()}"
    wait = throttle.retry_after(key)
    if wait is not None:
        minutes = -(-wait // 60)
        unit = "minute" if minutes == 1 else "minutes"
        raise TooManyAttempts(
            f"Too many sign-in attempts for this account. Try again in {minutes} {unit}.",
            retry_after=wait,
        )
    try:
        account = AccountService(db, hasher).authenticate(str(payload.email), payload.password)
    except Unauthenticated:
        throttle.record_failure(key)
        raise
    throttle.reset(key)
    return _session_for(account, tokens)


@router.get("/me")
def who_am_i(caller: Caller) -> PublicAccount:
    return PublicAccount.model_validate(caller)
