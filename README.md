# Nocturne

**An evening programme you can book from.** Nocturne lists upcoming concerts, conferences, matches, plays, workshops and festivals, lets people book seats in a couple of taps, and gives the box-office team the tools to run the programme.

The look is *house lights down*: the auditorium a minute before curtain. A velvet-dark house, cream programme type, one warm footlight colour for the action, and every event shown with a photograph of its kind. The next event you can still book opens the page with a live countdown, and a confirmed booking prints a paper ticket with a tear-off stub.

![What's on](docs/screenshots/02-whats-on.png)

| Layer | Stack |
| --- | --- |
| API | Python 3.13, FastAPI, SQLAlchemy 2, Alembic, Pydantic 2, PyJWT, bcrypt |
| Database | SQLite file for local development, PostgreSQL 17 in Docker and CI |
| Web | React 19, TypeScript, Tailwind CSS 4, Vite, wouter, TanStack Query, Zustand |
| Tests | pytest (113 tests, 97.6% coverage), Vitest + Testing Library + MSW (74 tests, 95% lines) |
| Delivery | Docker images, Caddy, Docker Compose, GitHub Actions |

## Contents

- [What you can do](#what-you-can-do)
- [Run it locally](#run-it-locally)
- [Run the whole stack in Docker](#run-the-whole-stack-in-docker)
- [How it is built](#how-it-is-built)
- [API](#api)
- [Business rules and where they live](#business-rules-and-where-they-live)
- [Tests](#tests)
- [Pipeline](#pipeline)
- [Decisions worth knowing](#decisions-worth-knowing)
- [Screenshots](#screenshots)

## What you can do

**As a guest**

- Create an account or sign in. The session survives a reload and ends cleanly when the token expires.
- See what's on: the next bookable event full width with a countdown to the doors, then photo cards by month, soonest first, each with its date, price and seats left.
- Narrow it down: pick one or more categories, type a name, venue or code, and fill in "at [venue] between [date] and [date], up to ₹[price]". Filters live in the address bar, so a search can be shared as a link.
- Book: choose how many tickets with the **−** and **+** buttons, see the total before confirming ("Booking fee: None"), and get a reference such as `K7QF-2MXD`. **Book** switches to **Sold out** or **Started** (at the exact minute the event starts) and is disabled.
- My tickets: every booking with its reference and status. **Cancel booking** asks for confirmation in place, and only appears while cancelling is still allowed.

**As the box-office team (admins)**

- See every event, past ones included, in one table.
- Schedule a new event, edit an event's details, or delete it (its bookings are cancelled and guests keep a record).
- Add seats to an event, which re-opens it if it was sold out.

## Run it locally

You need **Python 3.12+** and **Node.js 22+**. No database server is needed locally: the API creates a SQLite file.

### 1. API on http://localhost:8000

```bash
cd api
python -m venv .venv
# Windows:   .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -e ".[dev]"
cp .env.example .env            # Windows PowerShell: Copy-Item .env.example .env
uvicorn --factory nocturne.main:create_app --reload --port 8000
```

On start-up the API runs its migrations, creates the house admin from `.env` and, with `NOCTURNE_SEED_DEMO=true`, loads ten demo events dated from today. Interactive API docs are at http://localhost:8000/docs.

### 2. Web app on http://localhost:5173

```bash
cd web
npm install
npm run dev
```

Vite forwards `/api` to the API, so open http://localhost:5173 and either create an account or sign in as the house admin:

| Account | Email | Password |
| --- | --- | --- |
| Admin (box office) | `host@nocturne.app` | `Backstage#2026` |

These come from `api/.env.example`. Change them anywhere other than your own machine.

## Run the whole stack in Docker

```bash
cp .env.example .env     # then replace every value
docker compose up --build
```

Open http://localhost:8080. Caddy serves the app and forwards `/api` to the API container, which talks to PostgreSQL. Data lives in the `pgdata` volume; `docker compose down --volumes` removes it.

### Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `NOCTURNE_DATABASE_URL` | `sqlite:///./nocturne.sqlite3` | Any SQLAlchemy URL, e.g. `postgresql+psycopg://user:pass@host/db` |
| `NOCTURNE_JWT_SECRET` | development-only value | Signing key for access tokens. Set it in every real deployment |
| `NOCTURNE_TOKEN_TTL_MINUTES` | `120` | How long a sign-in lasts |
| `NOCTURNE_CORS_ORIGINS` | `http://localhost:5173` | Comma-separated origins allowed to call the API |
| `NOCTURNE_ADMIN_EMAIL` / `_PASSWORD` / `_NAME` | unset | House admin, created or updated on every start |
| `NOCTURNE_SEED_DEMO` | `false` | Load the demo programme into an empty catalogue |
| `NOCTURNE_SCHEMA_MODE` | `migrate` | `migrate` (Alembic), `create` (tests) or `none` |
| `NOCTURNE_BCRYPT_ROUNDS` | `12` | Password hashing cost |

## How it is built

```mermaid
flowchart LR
  subgraph Browser
    UI["React SPA<br/>wouter · TanStack Query · Zustand"]
  end
  subgraph Edge["Caddy (Docker) / Vite proxy (dev)"]
    P["/api/* → API<br/>everything else → index.html"]
  end
  subgraph API["FastAPI"]
    R["routers<br/>(HTTP only)"] --> S["services<br/>(business rules)"]
    S --> M["SQLAlchemy models<br/>+ guarded UPDATEs"]
  end
  DB[("SQLite file<br/>or PostgreSQL")]
  UI -->|"JSON + Bearer JWT"| P --> R
  M --> DB
```

The API is organised by **business capability**, not by technical layer. Each capability owns its models, schemas, service and router:

```
api/nocturne/
  accounts/       Account model, PasswordHasher, TokenIssuer, AccountService, /api/auth
  catalogue/      Event model, EventDraft, SearchCriteria, CatalogueService, /api/events
  reservations/   Booking model, seats.py (guarded seat moves), BookingService, booking routes
  problems.py     RFC 9457 problem responses; domain code raises, handlers translate
  db.py           Base, UTCDateTime and Money column types, engine and sessions
  deps.py         FastAPI dependencies: session, current account, admin guard
  migrations/     Alembic environment and versions
  seeding.py      the demo programme
web/src/
  app/            routes and the shell (glass top bar, tab bar on phones)
  features/       session, programme, booking, tickets, boxoffice
  lib/            HTTP client, API calls, money, dates, categories, types
  ui/             Stepper (− / +), fields, buttons, sheet, modal, cover photo, ticket perforation, barcode
  test/           MSW fake API, fixtures, render helper
```

Dependencies point one way: `reservations` uses `catalogue` and `accounts`; the catalogue never imports reservations. When an event is withdrawn, the catalogue calls the listeners it was given, and reservations registers one that cancels the bookings in the same transaction.

## API

Every route except `/api/health`, `/api/auth/register` and `/api/auth/login` needs `Authorization: Bearer <token>`. JSON uses snake_case; prices are rupees as numbers (`1250.5`).

| Method | Path | Who | What |
| --- | --- | --- | --- |
| GET | `/api/health` | anyone | Liveness plus a database round-trip |
| POST | `/api/auth/register` | anyone | `{full_name, email, password}` → `201 {access_token, token_type, expires_in, user}` |
| POST | `/api/auth/login` | anyone | `{email, password}` → same shape |
| GET | `/api/auth/me` | signed in | The current account |
| GET | `/api/events` | signed in | Upcoming events, soonest first. Admins may add `?include_past=true` |
| GET | `/api/events/search` | signed in | `q`, `name`, `venue`, `category` (repeatable), `date_from`, `date_to`, `price_min`, `price_max` |
| GET | `/api/events/{id}` | signed in | One event |
| POST | `/api/events` | admin | `{code, name, venue, category, starts_at, price, seats_available, description?}` → `201` + `Location` |
| PUT | `/api/events/{id}` | admin | Replace the descriptive fields (seat counts only change through bookings and add-seats) |
| DELETE | `/api/events/{id}` | admin | Withdraw the event → `204` |
| POST | `/api/events/{id}/add-seats` | admin | `{seats: 50}` |
| POST | `/api/events/{id}/book` | signed in | `{tickets: 2}` → `201` booking |
| GET | `/api/bookings/me` | signed in | Your bookings, newest first |
| POST | `/api/bookings/{id}/cancel` | the booker | Cancel your booking |

Categories: `concert`, `conference`, `sports`, `theatre`, `workshop`, `festival`. Dates take an ISO instant with an offset (`2027-01-15T19:30:00+05:30`); in search, a bare date (`2027-01-15`) means that whole day in UTC.

Errors are [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) problem documents:

```json
{
  "type": "urn:nocturne:problem:not-enough-seats",
  "title": "Conflict",
  "status": 409,
  "detail": "Only 3 seats are left for RAGA-MID.",
  "seats_available": 3,
  "requested": 5
}
```

Validation failures are `422` with an `errors` list of `{field, message}`, which the web app shows beside the matching field.

## Business rules and where they live

| Rule | Enforced in | Response |
| --- | --- | --- |
| Event codes are unique (ignoring case) | `CatalogueService._refuse_taken_code` + a partial unique index on live events | `409 event-code-taken` |
| A deleted event's code can be reused | soft delete (`withdrawn_at`) + the index only covers live events | |
| Ticket count is a whole number ≥ 1 | `TicketRequest` (rejects `2.5`, `"2"`, `true`, `null`) | `422` "tickets must be a whole number of at least 1" |
| No more tickets than seats left | `BookingService.book`, then `seats.take`'s guarded `UPDATE … WHERE seats_available >= n` | `409 not-enough-seats` / `409 sold-out` |
| Seats never change on a refused request | the guarded update is the only write, inside the same transaction | |
| Events that have started can't be booked | `Event.has_started` + the guarded update's `starts_at > now` | `409 event-started` |
| Booking record | user, event, tickets, unit price snapshot, total, `booked_at`, status, reference | `201` |
| Only the booker can cancel (admins included) | `BookingService.cancel` | `403` |
| Only before the event starts | same | `409 event-started` |
| Not twice | status check + a guarded status update | `409 already-cancelled` |
| Cancelling returns the seats | `seats.give_back` in the same transaction | |

## Tests

```bash
cd api && pytest --cov          # 113 tests, 97.6% coverage, floor 90%
cd web && npm run coverage      # 74 tests, 95% lines
```

The full report, with what each file covers, is in **[docs/TEST-REPORT.md](docs/TEST-REPORT.md)**.

Work went **red → green → refactor**: every feature starts with a `test(...)` commit whose tests fail, followed by the `feat(...)` commit that makes them pass, and `refactor(...)` commits that change structure without changing behaviour. `git log --oneline` tells the story, including a bug found by using the app in a browser (dialogs closing themselves under React StrictMode), which got its own failing test before the fix.

## Pipeline

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every push and pull request:

1. **api (sqlite)** and **api (postgres)**: ruff lint and format check, strict mypy, and the full pytest suite with coverage, once on SQLite and once against a PostgreSQL 17 service.
2. **web**: ESLint, TypeScript, Vitest with coverage thresholds, production build.
3. **compose smoke test**: builds both images, starts PostgreSQL + API + Caddy with health-gated start-up, then checks the SPA shell, the API health, an admin sign-in and the demo programme through Caddy.

JUnit and coverage reports are uploaded as build artifacts.

## Decisions worth knowing

- **Guarded updates instead of read-then-write.** Seats move only through `UPDATE … WHERE` statements that re-check the rule at write time and report how many rows changed. This holds on SQLite and PostgreSQL without explicit locks, and a test fires eight concurrent bookings at five seats to prove it.
- **Money in whole paise.** Prices are `Decimal` in Python and integers in the database (a `Money` column type), so totals are exact on every backend.
- **Instants in UTC, always aware.** The `UTCDateTime` column type refuses naive datetimes and hands back aware UTC values, so comparisons never mix zones.
- **Soft delete for events.** Bookings keep pointing at a real row, guests still see what happened, and the code is free again.
- **The account is re-read on every request.** Deleting an account or removing admin rights takes effect immediately, not when a token expires.
- **Problem details for every error**, with a stable `type` the web app can branch on and the server's own sentence it can show.
- **One booking holds up to 20 tickets.** The stepper stops there; larger groups book twice. The API's limit is the seats left.
- **No spinner arrows.** Every number the user adjusts has explicit − and + buttons.
- **Photographs without an image field.** Events carry no image, so `web/src/lib/covers.ts` gives each a photograph of its category: a fixed one for the demo programme and a stable pick for anything the box office adds. They are licensed Wikimedia Commons photographs, credited on `/covers/credits.html` and in `web/public/covers/credits.json`; swap in the organiser's own photographs there.

## Screenshots

![What's on, opening on the next event with a live countdown](docs/screenshots/02-whats-on.png)

| | |
| --- | --- |
| **The programme, by month**<br>![Programme](docs/screenshots/03-programme.png) | **Search and filters**<br>![Search](docs/screenshots/04-search.png) |
| **Booking sheet with − / +**<br>![Booking sheet](docs/screenshots/05-booking-sheet.png) | **The ticket, issued**<br>![Ticket issued](docs/screenshots/06-ticket-issued.png) |
| **My tickets: cancel in place**<br>![My tickets](docs/screenshots/07-my-tickets.png) | **Sign in**<br>![Sign in](docs/screenshots/01-sign-in.png) |
| **Box office**<br>![Box office](docs/screenshots/08-box-office.png) | **New event**<br>![New event](docs/screenshots/09-new-event.png) |
| **Add seats**<br>![Add seats](docs/screenshots/10-add-seats.png) | **On a phone**<br><img src="docs/screenshots/11-phone.png" width="260" alt="Nocturne on a phone"> <img src="docs/screenshots/12-phone-cards.png" width="260" alt="Event cards on a phone"> |

Photographs: Wikimedia Commons contributors under CC BY, CC BY-SA and CC0 ([full credits](web/public/covers/credits.json)).
