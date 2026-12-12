# Test report

Generated on 12 December 2026 from the commit that added this file. Full outputs:
[`test-report/api-pytest.txt`](test-report/api-pytest.txt) and
[`test-report/web-vitest.txt`](test-report/web-vitest.txt).

| Suite | Runner | Tests | Result | Coverage |
| --- | --- | --- | --- | --- |
| API (`api/`) | pytest 9, on a SQLite file per test | 113 | all passed | 97.6% statements and branches combined (floor: 90%) |
| API (`api/`) in CI | same suite on PostgreSQL 17 | 113 | run by the `api (postgres)` job | |
| Web (`web/`) | Vitest 5 + Testing Library + MSW | 74 | all passed | 94.7% lines, 89.4% branches, 91.4% functions |

## What the API suite covers

| File | Tests | Covers |
| --- | --- | --- |
| `test_service_shell.py` | 4 | health probe with a database round-trip, problem+json for unknown routes and malformed JSON, security headers |
| `test_accounts.py` | 18 | registration, case-insensitive unique emails, validation, sign-in, same answer for wrong password and unknown email, expired / tampered / orphaned tokens, house admin created and rotated from configuration |
| `test_catalogue.py` | 33 | admin-only create / replace / delete, unique codes ignoring case, field validation, no events in the past, upcoming-only listing, soft delete freeing the code |
| `test_search.py` | 17 | name, venue, one or more categories, date ranges (bare dates cover the day), inclusive price range, free text, combinations, backwards ranges, past and deleted events excluded |
| `test_reservations.py` | 36 | booking arithmetic and price snapshot, whole-number ticket counts, not more than seats left, sold out, started events, 8 concurrent guests for 5 seats never oversell, add seats, my bookings, owner-only single cancellation before the start, withdrawn events cancel their bookings |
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
| `app/App.test.tsx` | 7 | sign in, join with field errors, sign out, expired session, admin-only routes |
| `features/programme/ProgrammePage.test.tsx` | 11 | listing, Book disabled when sold out or started (live), filters, shared links, booking sheet with the stepper, server refusals |
| `features/tickets/MyTicketsPage.test.tsx` | 5 | passes, inline cancel confirmation, non-cancellable and withdrawn bookings, empty state |
| `features/boxoffice/BoxOfficePage.test.tsx` | 6 | listing, scheduling, duplicate codes, editing, adding seats with the stepper, deleting |

The web tests render the real app in `StrictMode` against an in-memory fake of the API served by MSW, so every screen test goes through real `fetch` calls.

## Re-running

```bash
cd api && .venv/Scripts/python -m pytest --cov        # macOS/Linux: .venv/bin/python
cd web && npm run coverage
```
