# Test report

Generated on 12 December 2026 from the commit that added this file. Full outputs:
[`test-report/api-pytest.txt`](test-report/api-pytest.txt),
[`test-report/web-vitest.txt`](test-report/web-vitest.txt) and
[`test-report/e2e-playwright.txt`](test-report/e2e-playwright.txt).

| Suite | Runner | Tests | Result | Coverage |
| --- | --- | --- | --- | --- |
| API (`api/`) | pytest 9, on a SQLite file per test | 132 | all passed | 97.9% statements and branches combined (floor: 90%) |
| API (`api/`) in CI | same suite on PostgreSQL 17 | 132 | run by the `api (postgres)` job | |
| Web (`web/`) | Vitest 5 + Testing Library + MSW | 82 | all passed | 92.6% lines, 89.0% branches, 89.3% functions |
| End to end (`web/e2e/`) | Playwright, browser → Vite → FastAPI → SQLite, nothing mocked | 9 (6 desktop, 3 phone) | all passed | |

## What the API suite covers

| File | Tests | Covers |
| --- | --- | --- |
| `test_service_shell.py` | 4 | health probe with a database round-trip, problem+json for unknown routes and malformed JSON, security headers |
| `test_security.py` | 6 | sign-in throttling per account and client (429 with Retry-After, cleared by a success, lifted after the window), the development signing key refused outside local SQLite |
| `test_accounts.py` | 18 | registration, case-insensitive unique emails, validation, sign-in, same answer for wrong password and unknown email, expired / tampered / orphaned tokens, house admin created and rotated from configuration |
| `test_catalogue.py` | 33 | admin-only create / replace / delete, unique codes ignoring case, field validation, no events in the past, upcoming-only listing, soft delete freeing the code |
| `test_search.py` | 17 | name, venue, one or more categories, date ranges (bare dates cover the day), inclusive price range, free text, combinations, backwards ranges, past and deleted events excluded |
| `test_reservations.py` | 36 | booking arithmetic and price snapshot, whole-number ticket counts, not more than seats left, sold out, started events, 8 concurrent guests for 5 seats never oversell, add seats, my bookings, owner-only single cancellation before the start, withdrawn events cancel their bookings |
| `test_booking_records.py` | 13 | one booking readable by its owner and the box office only (others get 404), the admin overview with guest name and email, filters by event, status and text, paging, bad paging refused, **100 guests racing for 10 seats get exactly 10** |
| `test_schema_and_seed.py` | 5 | Alembic migrations match the models with zero drift, run twice safely, serve the whole flow; the demo programme loads once |

## What the web suite covers

| File | Tests | Covers |
| --- | --- | --- |
| `lib/money.test.ts` | 5 | rupee formatting with Indian grouping, "Free", paise-exact totals |
| `lib/countdown.test.ts` | 3 | days, hours, minutes and seconds to the doors; stops at zero |
| `lib/covers.test.ts` | 3 | a fixed photograph for demo events, a stable pick by category for new ones |
| `lib/http.test.ts` | 10 | bearer token, query strings, JSON bodies, 204, problem documents to `ProblemError`, field errors, session expiry, network failure |
| `features/booking/rules.test.ts` | 13 | bookable / sold out / started, seat tone, − / + stepper bounds |
| `features/programme/timeline.test.ts` | 5 | grouping by local day and by month across a time-zone midnight, Today / Tomorrow labels |
| `features/programme/filters.test.ts` | 6 | filters to and from the address bar, mapping to the search API |
| `app/App.test.tsx` | 9 | sign in, show / hide password, a 429 lock-out explained, join with field errors, sign out, expired session, admin-only routes |
| `features/programme/ProgrammePage.test.tsx` | 11 | listing, Book disabled when sold out or started (live), filters, shared links, booking sheet with the stepper, server refusals |
| `features/tickets/MyTicketsPage.test.tsx` | 7 | passes, inline cancel confirmation, non-cancellable and withdrawn bookings, Upcoming / Past / Cancelled tabs, the account card, empty state |
| `features/boxoffice/BoxOfficePage.test.tsx` | 10 | listing, scheduling, duplicate codes, editing, adding seats with the stepper, deleting; the booking overview with guest details, status / text / event filters, opening an event's bookings from its row, paging, no matches |

The web tests render the real app in `StrictMode` against an in-memory fake of the API served by MSW, so every screen test goes through real `fetch` calls.

## Re-running

```bash
cd api && .venv/Scripts/python -m pytest --cov        # macOS/Linux: .venv/bin/python
cd web && npm run coverage
```

## What the end-to-end suite covers

`npm run e2e` (in `web/`) starts a real API on a fresh SQLite file and a Vite dev server, then drives a real browser. Nothing is mocked; checks on seat counts read the database through the API.

| Spec | Projects | Covers |
| --- | --- | --- |
| `guest.spec.ts` | desktop, phone | join (with show password), book two seats, the reference reaches My tickets, cancel, the seats come back in the database, the Cancelled tab |
| `guest.spec.ts` | desktop | a guest cannot open the box office, and the API answers 403 / 401 to its endpoints |
| `guest.spec.ts` | desktop, phone | no page is wider than a phone screen (this caught two real layout bugs) |
| `admin.spec.ts` | desktop | schedule an event, add seats, see a guest's booking with name and total, delete the event, the guest keeps a cancelled record |
| `admin.spec.ts` | desktop, phone | the box office fits a phone; its tables scroll inside their frame |
| `race.spec.ts` | desktop | 40 guests race for 5 seats over real HTTP: exactly five bookings, 35 refusals, zero seats left |
