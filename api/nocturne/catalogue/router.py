from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from nocturne.catalogue.schemas import EventDraft, EventView
from nocturne.catalogue.search import SearchCriteria
from nocturne.catalogue.service import CatalogueService
from nocturne.deps import Admin, Caller, DbSession

router = APIRouter(prefix="/api/events", tags=["catalogue"])


@router.get("")
def list_upcoming(db: DbSession, caller: Caller, include_past: bool = False) -> list[EventView]:
    """Upcoming events, soonest first. Admins may ask for past ones too."""
    events = CatalogueService(db).programme(include_past=include_past and caller.is_admin)
    return [EventView.model_validate(event) for event in events]


@router.get("/search")
def search(
    criteria: Annotated[SearchCriteria, Query()], db: DbSession, _caller: Caller
) -> list[EventView]:
    """Search upcoming events. Declared before ``/{event_id}`` so "search" is not an id."""
    return [EventView.model_validate(event) for event in CatalogueService(db).search(criteria)]


@router.post("", status_code=status.HTTP_201_CREATED)
def schedule(draft: EventDraft, db: DbSession, _admin: Admin, response: Response) -> EventView:
    event = CatalogueService(db).schedule(draft)
    response.headers["Location"] = f"/api/events/{event.id}"
    return EventView.model_validate(event)


@router.get("/{event_id}")
def show(event_id: int, db: DbSession, _caller: Caller) -> EventView:
    return EventView.model_validate(CatalogueService(db).get(event_id))


@router.put("/{event_id}")
def replace_details(event_id: int, draft: EventDraft, db: DbSession, _admin: Admin) -> EventView:
    return EventView.model_validate(CatalogueService(db).replace_details(event_id, draft))


@router.delete("/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
def withdraw(event_id: int, db: DbSession, _admin: Admin) -> None:
    # Imported here: reservations depends on the catalogue, not the other way round.
    from nocturne.reservations.service import void_bookings

    CatalogueService(db, on_withdraw=[void_bookings]).withdraw(event_id)
