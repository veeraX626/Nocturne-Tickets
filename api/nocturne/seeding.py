"""A demo programme so a fresh install has something worth browsing.

Dates are relative to "now", so the demo never goes stale. It is only
loaded into an empty catalogue and never touches real data.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from nocturne.catalogue.models import Category, Event
from nocturne.timekeeping import utcnow

IST = timezone(timedelta(hours=5, minutes=30))


@dataclass(frozen=True, slots=True)
class DemoEvent:
    code: str
    name: str
    venue: str
    category: Category
    days_ahead: int
    local_time: tuple[int, int]
    price: str
    seats: int
    capacity: int
    description: str


DEMO_PROGRAMME: tuple[DemoEvent, ...] = (
    DemoEvent(
        "RAGA-MID",
        "Ragas After Midnight",
        "Tata Theatre, NCPA, Mumbai",
        Category.CONCERT,
        3,
        (22, 30),
        "1250",
        86,
        320,
        "A late-night Hindustani classical set: sarod, tabla and a single lamp on stage.",
    ),
    DemoEvent(
        "SHIP-SML",
        "Build Small, Ship Often",
        "Jio World Convention Centre, Mumbai",
        Category.CONFERENCE,
        9,
        (9, 30),
        "4999",
        410,
        600,
        "One day of talks on small teams, short feedback loops and boring technology.",
    ),
    DemoEvent(
        "WZ-SZ-T1",
        "West Zone v South Zone, Day 1",
        "Wankhede Stadium, Mumbai",
        Category.SPORTS,
        5,
        (9, 0),
        "600",
        0,
        2000,
        "Opening day of the zonal final. Gates open at eight; bring a hat.",
    ),
    DemoEvent(
        "LANTERN",
        "The Lantern Keeper",
        "Ranga Shankara, Bengaluru",
        Category.THEATRE,
        14,
        (19, 30),
        "450",
        3,
        280,
        "A two-hander about a lighthouse, a storm and a letter that never arrives.",
    ),
    DemoEvent(
        "KILN-LAB",
        "Clay & Kiln: Wheel-throwing Basics",
        "Kala Ghoda Studio, Mumbai",
        Category.WORKSHOP,
        7,
        (11, 0),
        "2200",
        12,
        16,
        "Three hours at the wheel. Aprons, clay and firing included; you keep two pieces.",
    ),
    DemoEvent(
        "RANN-FM",
        "Full Moon over the Rann",
        "Dhordo, Kutch",
        Category.FESTIVAL,
        30,
        (18, 0),
        "0",
        900,
        1500,
        "Folk music, craft stalls and a walk onto the white salt desert at moonrise.",
    ),
    DemoEvent(
        "MONSOON",
        "Monsoon Jazz Sessions",
        "The Quarter, Royal Opera House, Mumbai",
        Category.CONCERT,
        18,
        (20, 0),
        "1800",
        140,
        180,
        "A quartet working through Coltrane and Indian film songs, two sets, no phones.",
    ),
    DemoEvent(
        "DATA-AMD",
        "Ahmedabad Data Summit",
        "IIM Ahmedabad Auditorium",
        Category.CONFERENCE,
        24,
        (10, 0),
        "1500",
        260,
        400,
        "Practitioners on forecasting, pricing and the data that never made it to a slide.",
    ),
    DemoEvent(
        "NGT-RUN",
        "Sabarmati Night 10K",
        "Sabarmati Riverfront, Ahmedabad",
        Category.SPORTS,
        12,
        (21, 0),
        "799",
        1200,
        3000,
        "A flat, floodlit 10K along the river. Timing chips and a medal for finishers.",
    ),
    DemoEvent(
        "TAMASHA",
        "Tamasha: A Marathi Folk Revue",
        "Shanmukhananda Hall, Mumbai",
        Category.THEATRE,
        40,
        (18, 30),
        "350",
        520,
        1200,
        "Lavani, powada and sharp political comedy from a touring troupe of twelve.",
    ),
)


def _start(item: DemoEvent, today: datetime) -> datetime:
    day = (today.astimezone(IST) + timedelta(days=item.days_ahead)).date()
    hour, minute = item.local_time
    return datetime(day.year, day.month, day.day, hour, minute, tzinfo=IST)


def seed_demo_programme(session: Session) -> int:
    """Load :data:`DEMO_PROGRAMME` if there are no events at all. Returns how many were added."""
    if session.scalar(select(func.count()).select_from(Event)):
        return 0
    today = utcnow()
    for item in DEMO_PROGRAMME:
        session.add(
            Event(
                code=item.code,
                name=item.name,
                venue=item.venue,
                category=item.category.value,
                description=item.description,
                starts_at=_start(item, today),
                price=Decimal(item.price),
                seats_available=item.seats,
                capacity=item.capacity,
            )
        )
    session.commit()
    return len(DEMO_PROGRAMME)
