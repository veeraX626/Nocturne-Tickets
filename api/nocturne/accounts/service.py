"""Use cases for accounts. Knows nothing about HTTP."""

from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from nocturne.accounts.models import Account
from nocturne.accounts.passwords import PasswordHasher
from nocturne.problems import Conflict, Unauthenticated

WRONG_CREDENTIALS = "Email or password is incorrect."


class EmailTaken(Conflict):
    slug = "email-taken"


class AccountService:
    def __init__(self, session: Session, hasher: PasswordHasher) -> None:
        self._session = session
        self._hasher = hasher

    def _find_by_email(self, email: str) -> Account | None:
        query = select(Account).where(func.lower(Account.email) == email.lower())
        return self._session.scalars(query).first()

    def register(self, full_name: str, email: str, password: str) -> Account:
        email = email.lower()
        if self._find_by_email(email) is not None:
            raise EmailTaken(f"{email} is already registered. Try signing in instead.")
        account = Account(
            full_name=full_name, email=email, password_hash=self._hasher.hash(password)
        )
        self._session.add(account)
        try:
            self._session.commit()
        except IntegrityError as exc:  # two sign-ups racing for the same address
            self._session.rollback()
            raise EmailTaken(f"{email} is already registered.") from exc
        return account

    def authenticate(self, email: str, password: str) -> Account:
        account = self._find_by_email(email)
        # Check a password even for unknown emails, so timing does not reveal which exist.
        stored = account.password_hash if account else self._hasher.hash("decoy-password")
        if not self._hasher.verify(password, stored) or account is None:
            raise Unauthenticated(WRONG_CREDENTIALS)
        return account

    def get(self, account_id: int) -> Account | None:
        return self._session.get(Account, account_id)

    def ensure_house_account(self, email: str, password: str, full_name: str) -> Account:
        """Create the configured admin, or bring an existing one in line with config."""
        account = self._find_by_email(email)
        if account is None:
            account = Account(email=email.lower(), full_name=full_name, password_hash="")
            self._session.add(account)
        if not account.password_hash or not self._hasher.verify(password, account.password_hash):
            account.password_hash = self._hasher.hash(password)
        account.is_admin = True
        self._session.commit()
        return account
