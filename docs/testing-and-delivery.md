# Testing and delivery

## How the work was done

Each capability was built on its own feature branch, stacked on the one before, in **red → green** pairs: a `test(...)` commit with failing tests that state the rule, then a `feat(...)` commit that makes them pass, with TypeScript and ESLint clean at every green commit.

| Branch | Adds |
| --- | --- |
| `feature/npm-workspace` | the root workspace; the web app moves to `apps/web` unchanged |
| `feature/api-shell` | configuration, pool, migration runner, health, problem documents, security headers |
| `feature/api-accounts` | register, sign in, tokens, the database-backed sign-in throttle |
| `feature/api-catalogue` | events: list, read, schedule, replace, withdraw |
| `feature/api-search` | search by text, category, venue, dates and price |
| `feature/api-bookings` | booking, add seats, my bookings, the overview, cancellation, the concurrency tests |
| `feature/api-seed` | the demo programme and box office account |
| `feature/payment-engine` | holds, the sandbox gateway, challenges, refunds, the ledger, the sweeper |
| `feature/stripe-gateway` | Stripe Checkout, signed webhooks, sync on return, late payments |
| `feature/idempotency-keys` | `Idempotency-Key` replays for booking and paying |
| `feature/web-checkout` | the payment step and payment states in the web app |
| `feature/e2e-express` | the Playwright suite on the real API and PostgreSQL, payment journeys |
| `feature/retire-python-api` | removes the old FastAPI service |
| `feature/docker` | images, Nginx, Compose, backups |
| `feature/ci` | the GitHub Actions pipeline |
| `feature/docs` | this documentation and the test report |

## The three suites

**API** (`apps/api`, Vitest + Supertest). Unit tests cover configuration, password hashing and tokens, card checks and both gateways. Integration tests drive the real Express app over HTTP against a real PostgreSQL database:

- `tests/support/global-setup.ts` drops and recreates the schema in `TEST_DATABASE_URL` and runs the migrations, so the tests always run on the schema production gets;
- `resetDatabase` truncates every table before each test;
- files run one at a time (`fileParallelism: false`) because they share the database; tests inside a file may still race each other on purpose;
- time comes from a `FixedClock`, so a test can open a hold, move the clock eleven minutes and run the sweeper;
- `TroubledGateway` wraps the sandbox and fails on request (no intent, no refund), and `FakeStripe` records Stripe calls while webhook signatures are made with Stripe's own signing code;
- `RecordingSender` captures emails (and fails or stalls on request) so the dispatcher's retries, give-up, lease recovery and concurrent runs can be driven step by step, and `startSmtpServer` runs a real SMTP server inside the test for the Nodemailer sender, including one that refuses the recipient.

Coverage thresholds: 90% statements, functions and lines, 80% branches. Current figures are in the [test report](TEST-REPORT.md).

**Web** (`apps/web`, Vitest + Testing Library + MSW). Screens render the whole app in `StrictMode` against an in-memory fake of the API (`src/test/fakeApi.ts`) served through real `fetch` calls. The fake knows holds, the test cards, the one-time password, refunds, Stripe redirects, idempotency keys, notifications and the email outbox.

**End to end** (`tests/e2e`, Playwright). `npm run test:e2e` empties the `nocturne_e2e` database (the script refuses any database without `e2e` in its name), migrates and seeds it, starts the API and a Vite server on spare ports, and drives Chromium on a desktop and a phone viewport. Nothing is mocked; seat counts are checked through the API. The API writes emails as `.eml` files to a temporary folder (`E2E_OUTBOX_DIR`), and a journey checks the bell, the outbox API, the box office preview and the email file.

```bash
npm run test:api                                   # needs PostgreSQL; TEST_DATABASE_URL in apps/api/.env
npm run test:web
E2E_CHANNEL=msedge npm run test:e2e                # or chrome, or `npx playwright install chromium` once
npm run coverage --workspace apps/api              # with the coverage report
```

## Continuous integration

`.github/workflows/ci.yml` runs on pushes to `main` and `feature/**`, and on pull requests. Jobs:

| Job | Does |
| --- | --- |
| `checks` | `npm ci`, TypeScript for both apps and the e2e specs, ESLint, `npm audit --omit=dev --audit-level=high` |
| `api` | the API suite with coverage against a `postgres:16-alpine` service; JUnit and coverage uploaded |
| `web` | the web suite (JUnit uploaded) and `npm run build` |
| `e2e` | after `api` and `web`: Playwright in Chromium against PostgreSQL 16; the HTML report and traces uploaded on failure |
| `compose` | after `checks`: writes a throwaway `.env`, `docker compose up --build`, waits for health, seeds, checks the app shell, the CSP header, the API's database, an admin sign-in and the programme through Nginx, registers a guest and finds the welcome email in Mailpit, takes a backup, prints logs on failure |

## Releasing

There is no deployment target in this repository. The Compose stack in [dockerization.md](dockerization.md) is production-shaped (non-root images, health-gated start, migrations before the API, backups), and the same images can be pushed to any registry.
