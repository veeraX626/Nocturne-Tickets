"""Imports every ORM model so ``Base.metadata`` knows the full schema."""

from nocturne.accounts.models import Account

__all__ = ["Account"]
