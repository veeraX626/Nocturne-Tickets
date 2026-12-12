from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Annotated

from pydantic import (
    AfterValidator,
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    PlainSerializer,
    StringConstraints,
)

from nocturne.catalogue.models import Category

EventCode = Annotated[
    str,
    StringConstraints(strip_whitespace=True, pattern=r"^[A-Za-z0-9][A-Za-z0-9-]{2,15}$"),
    AfterValidator(str.upper),
]
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
Rupees = Annotated[
    Decimal,
    Field(ge=0, le=1_000_000, decimal_places=2),
    PlainSerializer(float, return_type=float, when_used="json"),
]
SeatCount = Annotated[int, Field(ge=0, le=200_000)]


class EventDraft(BaseModel):
    """Everything an admin supplies when scheduling or re-describing an event."""

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "code": "RAGA-01",
                "name": "Ragas After Midnight",
                "venue": "Tata Theatre, NCPA, Mumbai",
                "category": "concert",
                "starts_at": "2027-01-15T19:30:00+05:30",
                "price": 1250,
                "seats_available": 120,
                "description": "A late-night Hindustani classical set.",
            }
        }
    )

    code: EventCode
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    venue: Text
    category: Category
    starts_at: AwareDatetime
    price: Rupees
    seats_available: SeatCount
    description: Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)] = ""


class EventView(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    name: str
    venue: str
    category: Category
    description: str
    starts_at: datetime
    price: Rupees
    seats_available: int
    capacity: int
