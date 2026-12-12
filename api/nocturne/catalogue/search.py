"""Search criteria for the programme, and how they become a SQL query."""

from __future__ import annotations

import re
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from typing import Annotated, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from sqlalchemy import Select, or_

from nocturne.catalogue.models import Category, Event

_BARE_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

Phrase = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


def _instant(raw: str, *, end_of_day: bool) -> datetime:
    """Turn ``2027-01-15`` (a whole UTC day) or a full ISO instant into an aware datetime."""
    if _BARE_DATE.match(raw):
        day = date.fromisoformat(raw) + timedelta(days=1 if end_of_day else 0)
        return datetime.combine(day, time.min, tzinfo=UTC)
    moment = datetime.fromisoformat(raw)
    if moment.tzinfo is None:
        raise ValueError(f"{raw!r} needs a time zone offset, e.g. +05:30 or Z")
    return moment


class SearchCriteria(BaseModel):
    """Query-string filters. Everything is optional and everything combines (AND)."""

    model_config = ConfigDict(extra="forbid")

    q: Phrase | None = None
    name: Phrase | None = None
    venue: Phrase | None = None
    category: list[Category] = Field(default_factory=list)
    date_from: str | None = Field(default=None, description="Date (whole day, UTC) or ISO instant")
    date_to: str | None = Field(default=None, description="Date (whole day, UTC) or ISO instant")
    price_min: Annotated[Decimal, Field(ge=0)] | None = None
    price_max: Annotated[Decimal, Field(ge=0)] | None = None

    @model_validator(mode="after")
    def _ranges_run_forwards(self) -> Self:
        prices = (self.price_min, self.price_max)
        if None not in prices and self.price_min > self.price_max:  # type: ignore[operator]
            raise ValueError("price_min must not be more than price_max")
        lower, upper = self.window()
        if lower and upper and lower >= upper:
            raise ValueError("date_from must be before date_to")
        return self

    def window(self) -> tuple[datetime | None, datetime | None]:
        """``[lower, upper)`` bounds on the start time. A bare ``date_to`` includes its day."""
        lower = _instant(self.date_from, end_of_day=False) if self.date_from else None
        upper = None
        if self.date_to:
            upper = _instant(self.date_to, end_of_day=True)
            if not _BARE_DATE.match(self.date_to):
                upper += timedelta(microseconds=1)  # an explicit instant is inclusive
        return lower, upper

    def narrow(self, query: Select[Event]) -> Select[Event]:
        if self.q:
            query = query.where(
                or_(
                    Event.name.icontains(self.q, autoescape=True),
                    Event.venue.icontains(self.q, autoescape=True),
                    Event.code.icontains(self.q, autoescape=True),
                )
            )
        if self.name:
            query = query.where(Event.name.icontains(self.name, autoescape=True))
        if self.venue:
            query = query.where(Event.venue.icontains(self.venue, autoescape=True))
        if self.category:
            query = query.where(Event.category.in_([c.value for c in self.category]))
        lower, upper = self.window()
        if lower:
            query = query.where(Event.starts_at >= lower)
        if upper:
            query = query.where(Event.starts_at < upper)
        if self.price_min is not None:
            query = query.where(Event.price >= self.price_min)
        if self.price_max is not None:
            query = query.where(Event.price <= self.price_max)
        return query
