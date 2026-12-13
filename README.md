# Nocturne

**An evening programme you can book from.** Nocturne lists upcoming concerts, conferences, matches, plays, workshops and festivals, lets people book and pay for seats in a couple of taps, and gives the box-office team the tools to run the programme.

The look is *house lights down*: the auditorium a minute before curtain. A velvet-dark house, cream programme type, one warm footlight colour for the action, and every event shown with a photograph of its kind. The next event you can still book opens the page with a live countdown, seats are held while you pay, and a paid booking prints a paper ticket with a tear-off stub.

![What's on](docs/screenshots/02-whats-on.png)

| Layer | Stack |
| --- | --- |
| API | Node.js 22, Express 5, TypeScript, Zod 4, node-postgres, bcryptjs, jsonwebtoken, helmet, Nodemailer |
| Database | PostgreSQL 16, always: a local server in development, a container in Docker, a service in CI. No in-memory or file database anywhere |
| Payments | A built-in sandbox gateway with test cards and a bank one-time-password step, or Stripe Checkout in test mode, behind one gateway port |
| Notifications | An in-app inbox behind a bell, and branded emails sent from a transactional outbox over SMTP (Mailpit in Docker, any provider in production) or written as `.eml` files in development |
| Web | React 19, TypeScript, Tailwind CSS 4, Vite, wouter, TanStack Query, Zustand |
| Tests | Vitest + Supertest against real PostgreSQL (224 tests, 94.3% statements), Vitest + Testing Library + MSW (109 tests, 93.4% lines), Playwright against the real stack (15) |
| Delivery | npm workspaces, multi-stage Docker images, Nginx, Docker Compose with migrations and backups, GitHub Actions |

## Contents

- [What you can do](#what-you-can-do)
- [Run it locally](#run-it-locally)
- [Run the whole stack in Docker](#run-the-whole-stack-in-docker)
- [Deploying to Render](#deploying-to-render)
- [Payments](#payments)
- [Notifications and email](#notifications-and-email)
- [How it is built](#how-it-is-built)
- [API](#api)
- [Business rules and where they live](#business-rules-and-where-they-live)
- [Security](#security)
- [Tests](#tests)
- [Pipeline](#pipeline)
- [Decisions worth knowing](#decisions-worth-knowing)
- [Known limitations](#known-limitations)
- [Screenshots](#screenshots)
- [My AI Usage](#my-ai-usage)

More detail lives in [`docs/`](docs): [API reference](docs/api.md), [architecture](docs/architecture.md), [testing and delivery](docs/testing-and-delivery.md), [Docker](docs/dockerization.md) and the [test report](docs/TEST-REPORT.md).

## What you can do

**As a guest**

- Browse without an account: the programme, search and every event's details are public. **Book** asks you to sign in (or join free) and brings you back to the same event afterwards.
- Create an account or sign in, with a button to show the password you typed. The session survives a reload and ends cleanly when the token expires.
- See what's on: the next bookable event full width with a countdown to the doors, then photo cards by month, soonest first, each with its date, price and seats left.
- Narrow it down: pick one or more categories, type a name, venue or code, and fill in "at [venue] between [date] and [date], up to ₹[price]". Filters live in the address bar, so a search can be shared as a link.
- Book: choose how many tickets with the **−** and **+** buttons and see the total before confirming ("Booking fee: None"). The seats are then **held for five minutes** while you pay, with the countdown on screen. With Razorpay you pay by UPI, card, netbanking or wallet in Razorpay Checkout; with the sandbox you pay by card (a test card fills in with one tap) and answer your bank's one-time password if it asks. Closing Checkout or a failed attempt keeps the hold so you can try again; when the clock runs out the seats go back on sale. Free events confirm straight away.
- **QR passes**: every seat gets its own pass ("Seat 1 of 3") with a scannable QR code, a **Valid / Checked in / Cancelled** badge and **Print pass**. The QR holds the ticket code signed with HMAC-SHA256, so a forged or edited code is refused at the door.
- Stay in the loop: a bell in the top bar counts what is new (a welcome, each confirmation, a hold that ran out, a cancellation, a refund, an event the house called off). Open it to read them and jump to the booking. The same news arrives by email, with the ticket laid out like the one in the app.
- My tickets: your name and email, the tickets you hold, and every booking with its reference, status and how it was paid, sorted into **All / Upcoming / Past / Cancelled**. A hold you walked away from says **Awaiting payment** with a **Complete payment** button. **Cancel booking** asks for confirmation in place; a paid booking is refunded in full, and the pass says where the money went.

**As the box-office team (admins)**

- See every event, past ones included, in one table.
- Schedule a new event, edit an event's details, or delete it: its bookings are cancelled, paid ones refunded, and guests keep a record.
- Add seats to an event, which re-opens it if it was sold out.
- See every booking with the guest's name and email: search by reference, name or email, filter by status (awaiting payment, confirmed, cancelled, expired) or event, 25 to a page.
- Read any payment's ledger through the API: every charge, decline, bank challenge, refund and void, in order.
- Run the door (**Box office › Door check-in**): scan a pass (USB and Bluetooth scanners type the QR and press Enter) or type the code printed under it. A green **Admit** banner names the guest and seat; a second scan of the same pass, a cancelled ticket or a forged QR gets a red banner that says why. A tally shows checked-in against admissible tickets.
- Watch the email outbox (**Box office › Emails**): what went out, what is queued for a retry and why, a preview of each email as the guest received it, and **Send again** for one that failed.

## Run it locally

You need **Node.js 20+** (22 recommended) and **PostgreSQL 16** running locally (any recent version works).

```bash
npm install                                   # installs both workspaces from the root

# Create the two databases (once). Adjust the user to your installation.
psql -U postgres -c "CREATE DATABASE nocturne"
psql -U postgres -c "CREATE DATABASE nocturne_test"

cp apps/api/.env.example apps/api/.env        # Windows PowerShell: Copy-Item apps/api/.env.example apps/api/.env
npm run db:migrate                            # applies migrations/0001 … 0006
npm run db:seed                               # the box office account and ten demo events, dated from today

npm run dev:api                               # API on http://localhost:4000 (migrates first)
npm run dev:web                               # web app on http://localhost:5174
```

Vite forwards `/api` to the API, so open http://localhost:5174 and either create an account or sign in as the box office:

| Account | Email | Password |
| --- | --- | --- |
| Admin (box office) | `host@nocturne.app` | `Backstage#2026` |

These come from `apps/api/.env.example`. Change them anywhere other than your own machine. In development emails are not sent: each one is written to `apps/api/outbox/` as an `.eml` file you can open in any mail client (set `EMAIL_TRANSPORT=smtp` and `SMTP_URL` to send them). The API refuses to start while a migration is pending, and refuses a `DATABASE_URL` that is not PostgreSQL.

| Root script | Does |
| --- | --- |
| `npm run dev:api` / `dev:web` | Run the API (watch mode) / the Vite dev server |
| `npm run db:migrate` / `db:seed` | Apply pending migrations / add the admin and demo programme (safe to repeat) |
| `npm test` | API and web suites |
| `npm run test:api` / `test:web` / `test:e2e` | One suite at a time |
| `npm run typecheck` / `lint` / `build` | Across both workspaces (and the e2e specs) |

The configuration, all from the environment, is listed in [`apps/api/.env.example`](apps/api/.env.example) and validated with Zod at start-up; the full table is in [docs/dockerization.md](docs/dockerization.md#configuration).

## Run the whole stack in Docker

```bash
cp .env.docker.example .env      # then set POSTGRES_PASSWORD, JWT_SECRET and SEED_ADMIN_PASSWORD
docker compose up --build -d
docker compose --profile seed run --rm seed     # optional: box office account + demo programme
```

Open http://localhost:8080, and http://localhost:8025 for **Mailpit**, which catches every email the app sends until `SMTP_URL` points at a real provider. Compose starts PostgreSQL 16, waits for it to be healthy, runs the migrations once, starts the API when they succeed, and starts Nginx (the built web app plus a proxy for `/api`) when the API is healthy. A `db-backup` service writes a `pg_dump` into `./backups` every day; `scripts/db/restore.sh` puts one back. See [docs/dockerization.md](docs/dockerization.md).

## Deploying to Render

`render.yaml` is a Blueprint for a free PostgreSQL 16 database, the API (Node 22, `NODE_ENV=production`, health check `/healthz`) and the web app as a static site (every path rewritten to `index.html`).

1. Push this branch to GitHub. In Render choose **New › Blueprint**, pick the repository and branch, and apply. Render creates `nocturne-db`, `nocturne-api` and `nocturne-web`, and generates `JWT_SECRET` and `QR_SECRET`.
2. Fill in the values the Blueprint asks for (marked `sync: false`):

   | Service | Variable | Value |
   | --- | --- | --- |
   | nocturne-api | `CORS_ORIGIN` | `https://nocturne-web.onrender.com` (the static site's URL; comma-separate several) |
   | nocturne-api | `APP_BASE_URL` | `https://nocturne-web.onrender.com` (links in emails) |
   | nocturne-api | `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | From Razorpay › Account & Settings › API keys (`rzp_test_…` for test mode) |
   | nocturne-api | `RAZORPAY_WEBHOOK_SECRET` | The secret you type when adding the webhook (step 4) |
   | nocturne-api | `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | The box-office login created on start |
   | nocturne-api | `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` | Optional: confirmations by email. Leave blank to skip email |
   | nocturne-web | `VITE_API_URL` | `https://nocturne-api.onrender.com/api` |

   Blank values count as unset, so optional fields can stay empty. Without the Razorpay keys the app runs but priced bookings answer `503` (nothing is held or charged); free events still work.
3. Redeploy `nocturne-web` after setting `VITE_API_URL` (Vite reads it at build time). The API's start command migrates, seeds (the admin, plus the demo programme into an empty catalogue) and starts the server.
4. In Razorpay › Webhooks add `https://nocturne-api.onrender.com/api/webhooks/razorpay` with the events `payment.captured` and `payment.failed`.

Why the build commands look the way they do: they delete `node_modules` and any lockfile, then run `npm install --include=dev --no-package-lock --legacy-peer-deps`. Render sets `NODE_ENV=production`, which would otherwise skip TypeScript and `@types/*`, and a lockfile written on Windows or macOS can pin native packages (esbuild, rollup) Linux cannot run. The API build copies `migrations/` into `dist/`; the pool turns on TLS for `render.com` and `sslmode=require` URLs and stays plain for Render's internal URL and local databases. Render's free database expires after 30 days, and free services sleep after 15 idle minutes (the first request then takes a moment).

## Payments

A booking for a priced event is **held**, not confirmed: the seats are taken off sale at once (so nobody can buy them out from under you) and a payment is opened. The booking is confirmed only when the money is in. Holds that run out are released by a sweeper every few seconds and, before any new booking takes seats, by that booking's own transaction, so an abandoned checkout never blocks the next buyer.

```mermaid
stateDiagram-v2
  [*] --> pending: book (priced event)
  [*] --> confirmed: book (free event)
  pending --> confirmed: payment succeeded
  pending --> expired: hold ran out (seats back on sale)
  pending --> cancelled: guest cancels (payment voided)
  confirmed --> cancelled: guest cancels / event withdrawn (full refund)
```

`PAYMENT_GATEWAY` chooses how the money moves:

- **`razorpay`** (the Render default): Razorpay Standard Checkout. When the guest presses Pay, `POST /api/payments/orders` checks that the booking is theirs and still held, and creates a Razorpay Order for the amount **in the database** (never one sent by the browser). Checkout returns `order_id`, `payment_id` and a signature; `POST /api/payments/verify` checks `HMAC-SHA256(key_secret, "order_id|payment_id")` in constant time and only then, in one transaction, captures the payment, confirms the booking, issues one ticket per seat and records the notification. An invalid signature is a `400` that changes nothing. `POST /api/webhooks/razorpay` checks `X-Razorpay-Signature` over the raw body and applies `payment.captured` (confirming the booking even if the browser never returned) and `payment.failed` (a "payment didn't go through" notification; the hold stays open). Replays of either are recognised, so tickets and notifications are never duplicated. Missing keys give `503`; a payment is never faked.

- **`sandbox`** (default): a built-in gateway that behaves like a card processor's test mode. Cards are checked with the Luhn digit and answered by number:

  | Card | Result |
  | --- | --- |
  | `4242 4242 4242 4242`, `5555 5555 5555 4444` | approved |
  | `4000 0027 6000 3184` | the bank asks for a one-time password: `123456` (three tries) |
  | `4000 0000 0000 0002` | declined |
  | `4000 0000 0000 9995` | insufficient funds |
  | `4000 0000 0000 0069` | expired card |
  | `4000 0000 0000 0127` | incorrect CVC |

  Any future expiry and any 3-digit CVC. Card numbers and CVCs are used once and never stored; a payment keeps only the brand and last four digits.

- **`stripe`**: Stripe Checkout in test mode. The guest pays on Stripe's hosted page, so no card data reaches Nocturne. Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`, point a webhook (or `stripe listen --forward-to localhost:4000/api/payments/webhooks/stripe`) at the API, and the booking confirms when Stripe's signed `checkout.session.completed` arrives. The return page also asks the API to check with Stripe, so it does not have to wait for the webhook.

Either way, every state change is written to an append-only ledger in the same transaction, refunds carry a stable idempotency key so a retry never refunds twice, and a payment that lands after its hold ran out re-takes the seats if they are still free or is refunded at once if they are not.

## Notifications and email

Whatever happens to a booking is told to its guest twice: in the app, behind the bell, and by email.

| Event | In the app | Email subject |
| --- | --- | --- |
| Account created | Welcome to Nocturne | Welcome to Nocturne, Mira |
| Booking confirmed (paid, or free) | Booking K7QF-2MXD confirmed | Your tickets for Ragas After Midnight · K7QF-2MXD |
| Hold ran out unpaid | Your hold on Ragas After Midnight ran out | the same |
| Guest cancelled | Booking K7QF-2MXD cancelled | the same, saying what is being refunded and to which card |
| Refund settled | Refund of ₹2,500 sent | Refund of ₹2,500 for booking K7QF-2MXD |
| Event withdrawn by the house | Ragas After Midnight has been cancelled | the same, with the refund |

**A transactional outbox.** The notification and the email are written **in the same database transaction** as the change they describe, so a booking can never be confirmed without its email being queued, and a rolled-back payment never sends one. Each fact has a dedupe key (`booking_confirmed:booking:42`), so a webhook that arrives twice or a retried request notifies once. Emails are rendered when they are queued, in the display time zone (`DISPLAY_TIME_ZONE`), as branded HTML with a plain-text twin.

**A dispatcher sends them.** Every few seconds it claims due emails with `FOR UPDATE SKIP LOCKED` and a 60-second lease, sends each outside any transaction, and records the outcome: **sent** with the server's Message-ID, a **retry** after 30 s, 1 min, 2 min… (at most an hour), or **failed** after `EMAIL_MAX_ATTEMPTS`, for the box office to look at and send again. Several API processes can run it at once without sending anything twice, and an email left half-sent by a crashed process is taken back when its lease runs out.

`EMAIL_TRANSPORT` picks the way out: `smtp` (any server: Mailpit, SES, Postmark, Mailgun…; `smtp://` with STARTTLS or `smtps://`) or `file` (`.eml` files, the development default). Every email is marked `Auto-Submitted: auto-generated` so mail servers don't answer it.

## How it is built

```mermaid
flowchart LR
  subgraph Browser
    UI["React SPA<br/>wouter · TanStack Query · Zustand"]
  end
  subgraph Edge["Nginx (Docker) / Vite proxy (dev)"]
    P["/api/* → API<br/>everything else → index.html"]
  end
  subgraph API["Express API"]
    R["routes + Zod validators<br/>(HTTP only)"] --> S["services<br/>(business rules)"]
    S --> Port["repository ports"] --> PG["PostgreSQL repositories<br/>+ unit of work"]
    S --> G["payment gateway port"]
    S --> N["notifier<br/>(inbox + outbox, same transaction)"]
    D["email dispatcher"] --> M["email sender port"]
  end
  G --> SB["sandbox gateway"]
  G --> ST["Stripe Checkout"]
  DB[("PostgreSQL 16")]
  UI -->|"JSON + Bearer JWT<br/>+ Idempotency-Key"| P --> R
  PG --> DB
  ST -.->|"signed webhooks"| R
  N --> DB
  D --> DB
  M --> SMTP["SMTP: Mailpit / provider<br/>(.eml files in dev)"]
```

```
apps/api/
  migrations/       plain SQL, applied in order, checksummed (0001 accounts … 0006 notifications and email outbox)
  src/config/       env.ts: the whole configuration, validated with Zod
  src/db/           pool, withTransaction, the migration runner
  src/domain/       plain types and rules: events, bookings, payments, money in paise, the clock, problems
  src/repositories/ ports.ts (interfaces) and pg/ (SQL implementations, the unit of work)
  src/payments/     the gateway port, the sandbox gateway, the Stripe Checkout adapter, card checks
  src/notifications/ the notifier and the email templates (HTML + plain text)
  src/email/        the email sender port, SMTP and .eml file senders
  src/services/     auth, catalogue, bookings, payments, notifications, the hold sweeper, the email dispatcher, the demo seed
  src/security/     password hashing, tokens, the sign-in throttle
  src/validators/   a Zod schema for every request body and query
  src/http/         the Express app, routes, middleware (auth, errors, idempotency), presenters
  src/container.ts  the composition root: the one place that picks implementations
  tests/            unit/, integration/ (against a real PostgreSQL database), support/
apps/web/src/
  app/              routes and the shell (glass top bar, tab bar on phones)
  features/         session, programme, booking (sheet and payment step), tickets, notifications (the bell), boxoffice (with the email outbox)
  lib/              HTTP client, API calls, money, dates, cards, categories, types
  ui/               Stepper (− / +), fields, tabs, buttons, sheet, modal, cover photo, perforation, barcode
  test/             MSW fake API, fixtures, render helper
tests/e2e/          Playwright journeys against the real API and database
docker/, scripts/db/, compose.yaml
```

Services depend on ports (`UnitOfWork`, `PaymentGateway`, `EmailSender`, `Clock`, `PasswordHasher`), never on PostgreSQL, Stripe or SMTP directly; `container.ts` wires the real ones, and tests swap in a fixed clock or a misbehaving gateway. More in [docs/architecture.md](docs/architecture.md).

## API

Every route except `/api/health` (and `/healthz`), `/api/auth/register`, `/api/auth/login`, browsing events and the gateway webhooks needs `Authorization: Bearer <token>`. JSON uses snake_case; prices are rupees as numbers (`1250.5`). The full reference, with every body and problem type, is in **[docs/api.md](docs/api.md)**.

| Method | Path | Who | What |
| --- | --- | --- | --- |
| GET | `/api/health` | anyone | Liveness plus a database round trip |
| POST | `/api/auth/register` | anyone | `{full_name, email, password}` → `201 {access_token, token_type, expires_in, user}` |
| POST | `/api/auth/login` | anyone | Same shape. `429` with `Retry-After` after too many wrong passwords |
| GET | `/api/auth/me` | signed in | The current account |
| GET | `/api/events` | anyone | Upcoming events, soonest first. Admins may add `?include_past=true` |
| GET | `/api/events/search` | anyone | `q`, `name`, `venue`, `category` (repeatable), `date_from`, `date_to`, `price_min`, `price_max` |
| GET | `/api/events/{id}` | anyone | One event |
| POST | `/api/events` | admin | Schedule an event → `201` + `Location` |
| PUT | `/api/events/{id}` | admin | Replace the descriptive fields |
| DELETE | `/api/events/{id}` | admin | Withdraw it; bookings are cancelled and refunded → `204` |
| POST | `/api/events/{id}/add-seats` | admin | `{seats: 50}` |
| POST | `/api/events/{id}/book` | signed in | `{tickets: 2}` → `201` booking: `pending` with a `payment` and `hold_expires_at`, or `confirmed` if free. Honours `Idempotency-Key` |
| POST | `/api/payments/{id}/confirm` | the booker | `{card: {number, exp_month, exp_year, cvc, holder?}}` or `{otp}` → the booking. Honours `Idempotency-Key` |
| POST | `/api/payments/orders` | the booker | Razorpay: `{booking_id}` → `201 {key_id, order_id, amount, amount_paise, currency, …}` for a held booking; `409 hold-expired`, `503` without keys |
| POST | `/api/payments/verify` | the booker | Razorpay: `{razorpay_order_id, razorpay_payment_id, razorpay_signature}` → the confirmed booking; `400 invalid-signature` |
| POST | `/api/webhooks/razorpay` | Razorpay | Signed webhook (`X-Razorpay-Signature`, raw body): `payment.captured`, `payment.failed` |
| POST | `/api/payments/{id}/sync` | the booker | Ask the gateway how the payment stands (after Stripe's page) |
| GET | `/api/payments/{id}/ledger` | admin | Every charge, decline, challenge, refund and void |
| POST | `/api/payments/webhooks/stripe` | Stripe | Signed webhook (raw body) |
| GET | `/api/bookings/me` | signed in | Your bookings, newest first, each with `issued_tickets`: one pass per seat with its code, signed `qr_token` and status |
| GET | `/api/bookings/{id}` | the booker or an admin | One booking; anyone else gets the same `404` as for an id that does not exist |
| GET | `/api/bookings` | admin | Every booking with its guest. Filters `event_id`, `status`, `q`; paging `limit`, `offset` |
| POST | `/api/bookings/{id}/cancel` | the booker | Cancel: an unpaid hold is voided, a paid booking refunded |
| GET | `/api/notifications` | signed in | Your notifications, newest first, with the unread count. Paging `limit`, `before` |
| GET | `/api/notifications/unread-count` | signed in | `{unread: 3}`, for the badge |
| PATCH | `/api/notifications/{id}/read` | the recipient | Mark one read (repeating it changes nothing); someone else's is a `404`. `POST` also accepted |
| PATCH | `/api/notifications/read-all` | signed in | Mark all your own read → `{unread: 0}`. `POST` also accepted |
| POST | `/api/admin/tickets/check-in` | admin | `{code}`: a QR payload (signature checked) or a typed ticket code → `200 {ticket, count}`; `409 already-checked-in` with `checked_in_at`, `409 ticket-cancelled`, `400 invalid-ticket-signature` |
| GET | `/api/admin/tickets/stats` | admin | `{checked_in, admissible}`, optionally for one `event_id` |
| GET | `/api/emails` | admin | The email outbox, newest first. Filter `status` (`queued`, `sending`, `sent`, `failed`); paging `limit`, `offset` |
| GET | `/api/emails/{id}` | admin | One email with its text and HTML bodies |
| POST | `/api/emails/{id}/retry` | admin | Queue a failed email again with fresh attempts (`409 email-not-failed` otherwise) |

Errors are [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) problem documents with a stable `type`:

```json
{
  "type": "urn:nocturne:problem:payment-declined",
  "title": "Payment Required",
  "status": 402,
  "detail": "Your card was declined.",
  "decline_code": "card_declined"
}
```

Validation failures are `422` with an `errors` list of `{field, message}`, which the web app shows beside the matching field.

## Business rules and where they live

| Rule | Enforced in | Response |
| --- | --- | --- |
| Event codes are unique (ignoring case) among live events | `CatalogueService` + the partial unique index `events_live_code_key` | `409 event-code-taken` |
| A deleted event's code can be reused | soft delete (`withdrawn_at`); the index covers live events only | |
| Ticket count is a whole number ≥ 1 | `ticketRequestSchema` (rejects `2.5`, `"2"`, `true`, `null`) | `422` "tickets must be a whole number of at least 1" |
| No more tickets than seats left, never oversold | `BookingService.book` → `EventRepository.takeSeats`: one `UPDATE … SET seats_available = seats_available - n WHERE seats_available >= n AND starts_at > now` | `409 not-enough-seats` / `409 sold-out` |
| Events that have started can't be booked | the same guarded update | `409 event-started` |
| Priced bookings hold their seats until paid | `BookingService.book` (status `pending`, `hold_expires_at`) | `201` with a payment |
| A lapsed hold gives its seats back | `HoldSweeper` (`FOR UPDATE SKIP LOCKED`), and lapsed holds read as `expired` at once | |
| A payment is charged at most once | the payment row is locked and its state checked before charging; `Idempotency-Key` replays retries | `409 already-paid` |
| Card details are never stored | `PaymentService` passes them to the gateway and keeps brand and last four only | |
| Only the booker can pay for or cancel a booking (admins included) | `PaymentService`, `BookingService.cancel` | `404` / `403` |
| Not after the event starts, not twice | `BookingService.cancel` under `FOR UPDATE OF b, e` | `409 event-started` / `409 already-cancelled` |
| Cancelling returns the seats and refunds a paid booking in full | the same transaction returns seats; the refund follows with a stable idempotency key, retried by the sweeper if the gateway is down | payment `refunded` or `refund_pending` |
| Withdrawing an event cancels, refunds or voids all its bookings | a catalogue listener inside the withdrawal transaction, refunds after commit | |
| Every money movement is on record | `payment_transactions`, written in the same transaction as the state change | |
| Webhooks are genuine and applied once | Stripe signature check over the raw body; `webhook_events` deduplicates | `400 invalid-signature` |
| Bookings are visible to their booker and the box office only | `BookingService.bookingFor` | `404` for anyone else |
| The booking overview and ledgers are for the box office | `authorize("admin")` | `403` for guests, `401` without a token |
| Every booking change is told to its guest, once | `Notifier` writes the notification and the queued email in the change's own transaction; `dedupe_key` is unique | |
| Notifications are private | `NotificationService` filters by the signed-in account | `404` for anyone else's |
| A queued email is sent by one worker at a time and retried with backoff | `EmailDispatcher`: `FOR UPDATE SKIP LOCKED`, a lease, `failed` after `EMAIL_MAX_ATTEMPTS` | |
| The outbox is for the box office | `authorize("admin")` on `/api/emails` | `403` / `401` |
| Repeated wrong passwords slow down | `LoginThrottle`, counted in the database per account and client | `429 too-many-attempts` + `Retry-After` |

## Security

- **Passwords** are hashed with bcrypt (cost 12, after a SHA-256 step so long passphrases are not truncated) and never returned. A wrong password and an unknown email get the same answer and take the same time.
- **Tokens** are HS256 JWTs with an expiry. The account is re-read on every request, so removing an account or its admin rights takes effect at once. In production the API refuses a signing key shorter than 32 characters or the example one.
- **Authorisation is on the server.** Admin routes use one `authorize("admin")` guard; the web app hiding the box office is a convenience (an end-to-end test checks the API refuses a guest). Other people's bookings and payments answer `404`, so they reveal nothing.
- **Payments:** card numbers and CVCs are used for one request and never written anywhere; with Stripe they never reach the API at all. Stripe webhooks are verified against the raw body with the webhook secret before anything is read from them.
- **Guessing is slowed:** past 10 wrong passwords for one account from one client in 15 minutes, sign-in answers `429`. The count lives in PostgreSQL, so it holds across several API processes.
- **No string-built SQL.** Every query uses bound parameters, and text searches escape `%`, `_` and `\`.
- **Headers:** helmet on the API (`nosniff`, `DENY` framing, a strict referrer policy, no `X-Powered-By`); Nginx adds a Content-Security-Policy that allows scripts, styles, fonts, images and API calls from the app's own origin only.
- **Secrets** come from the environment. `compose.yaml` refuses to start without `POSTGRES_PASSWORD` and `JWT_SECRET`, the seed job without an admin password, and there is no public way to become an admin.
- **Emails** are rendered with every guest-supplied value HTML-escaped, previewed in the box office inside a sandboxed frame (no scripts), and SMTP credentials live only in `SMTP_URL`.
- **Containers** run as unprivileged users (`node`, unprivileged Nginx) and ship no compilers. Runtime dependencies are audited in CI with `npm audit`.

## Tests

```bash
npm run test:api          # 224 tests against PostgreSQL (TEST_DATABASE_URL), 94.3% statements
npm run test:web          # 109 component and unit tests, 93.4% lines
npm run test:e2e          # 15 Playwright journeys against the real API and database
```

The API suite runs against a real PostgreSQL database (`nocturne_test`): global setup rebuilds the schema through the migrations, and every test starts from empty tables. Time is a fixed clock the tests move by hand, which is how holds expire and events start on cue. The payment tests use the sandbox gateway and a deliberately unreliable one, and the Stripe tests use a recording fake of the Stripe client with real webhook signatures. The email tests send through a real SMTP server started inside the test (Nodemailer's `smtp-server`), including one that refuses the recipient, and drive the dispatcher's retries, lease recovery and concurrent runs.

The end-to-end suite empties a dedicated `nocturne_e2e` database, migrates and seeds it, and starts the API and Vite on spare ports, so it runs beside a dev server. Its API writes emails as `.eml` files to a temporary folder, and a journey checks the bell, the outbox and the email file itself. Locally it can use an installed browser: `E2E_CHANNEL=msedge npm run test:e2e` (or `chrome`); otherwise run `npx playwright install chromium` once.

The full report, with what each file covers, is in **[docs/TEST-REPORT.md](docs/TEST-REPORT.md)**.

Work went **red → green → refactor**: every feature starts with a `test(...)` commit whose tests fail, followed by the `feat(...)` commit that makes them pass. Each piece of the rewrite lives on its own feature branch (accounts, catalogue, search, bookings, payments, Stripe, idempotency, checkout, end to end, Docker, CI, docs, notifications, email delivery, the bell and outbox in the web app, notifications in operations), so `git log` tells the story a step at a time.

## Pipeline

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every push to `main` or a `feature/**` branch and on pull requests:

1. **checks**: TypeScript across the API, the web app and the e2e specs; ESLint; `npm audit` of runtime dependencies.
2. **api tests**: the Vitest suite with coverage thresholds against a PostgreSQL 16 service container.
3. **web tests and build**: Vitest with Testing Library and MSW, then the production builds.
4. **end to end**: Playwright in Chromium against the real API on PostgreSQL 16, including the payment journeys and a 40-guest race for five seats.
5. **compose smoke test**: builds both images, brings up database, migrations, Mailpit, API and Nginx, seeds, checks health, the Content-Security-Policy and an admin sign-in through Nginx, registers a guest and finds their welcome email in Mailpit (delivered over SMTP), and takes a backup.

JUnit and coverage reports, and the Playwright report with traces on failure, are uploaded as build artifacts.

## Decisions worth knowing

- **PostgreSQL everywhere.** The configuration refuses anything but a `postgres://` URL, and tests run against a real server, so what is tested is what runs.
- **Guarded updates instead of read-then-write.** Seats move only through `UPDATE … WHERE` statements that re-check the rule at write time. Tests fire 100 concurrent bookings at ten seats and five simultaneous cancellations at one booking, and the e2e suite races 40 guests over real HTTP.
- **One lock order.** Anything that touches a booking, its event and its payment locks them in that order, so concurrent cancels, payments, webhooks and the sweeper cannot deadlock.
- **Slow calls outside transactions.** Opening a payment or refunding talks to the gateway after the database work commits, so a slow gateway never holds a row lock; failures are recorded and retried.
- **Holds instead of pay-first.** Taking seats off sale before payment means a guest never pays for seats that are gone; the ten-minute limit and the sweeper keep abandoned holds from blocking the house.
- **An outbox, not "send after commit".** Emails are rows written with the change they describe and sent by a separate worker, so an SMTP outage never fails a booking or loses an email, and the box office can see every email's fate.
- **Money in whole paise** (`integer` columns), converted to rupees only at the edge.
- **Plain SQL migrations** with checksums and an advisory lock: an edited migration is refused, two deploys cannot migrate at once, and the API will not start on an old schema.
- **Problem details for every error**, with a stable `type` the web app can branch on and the server's own sentence it can show.
- **The frontend kept its design.** The rewrite changed the engine; the web app gained only the payment step and the new statuses, in its existing style.
- **No spinner arrows.** Every number the user adjusts has explicit − and + buttons, and card fields are text inputs with numeric keyboards.
- **Photographs without an image field.** Events carry no image, so `apps/web/src/lib/covers.ts` gives each a photograph of its category. They are licensed Wikimedia Commons photographs, credited in `apps/web/public/covers/credits.json`.

## Known limitations

- **Admins cannot cancel a guest's booking.** The brief says only the user who made a booking can cancel it; withdrawing an event is how the house cancels (with refunds).
- **Full refunds only.** Cancelling refunds the whole booking; there are no partial refunds or cancellation fees.
- **One currency per deployment** (`PAYMENT_CURRENCY`, rupees by default).
- **No camera scanning in the browser.** The door panel takes what a hardware scanner types (or a typed code); phone-camera scanning is not built in.
- **QR passes are on screen and printed from the browser**; there is no PDF download.
- **The sandbox is a simulation.** It exercises every path (approve, decline, challenge, refund, outage) without moving money; real money needs the Stripe gateway with live keys and Stripe's own compliance steps.
- **No separate event page.** The booking sheet is the event's detail view; there is no `/events/:id` address to share.
- **Email is delivered at least once.** If a process dies after the SMTP server accepted an email but before it was marked sent, the email is sent again when its lease runs out. Guests have no email preferences or unsubscribe yet (every email is about a booking they made).
- **The bell polls.** The unread count is checked every 30 seconds and right after the guest does anything; there is no push channel (WebSocket or server-sent events).
- **Tokens cannot be revoked early.** Signing out forgets the token in the browser; the token stays valid until it expires (one day by default).

## Screenshots

![What's on, opening on the next event with a live countdown](docs/screenshots/02-whats-on.png)

| | |
| --- | --- |
| **Seats held while you pay**<br>![Checkout](docs/screenshots/15-checkout.png) | **The bank's one-time password**<br>![One-time password](docs/screenshots/16-otp.png) |
| **The ticket, paid and issued**<br>![Ticket issued](docs/screenshots/17-paid-ticket.png) | **My tickets: paid, awaiting payment, refunded**<br>![My tickets with payments](docs/screenshots/18-tickets-payments.png) |
| **The programme, by month**<br>![Programme](docs/screenshots/03-programme.png) | **Search and filters**<br>![Search](docs/screenshots/04-search.png) |
| **Booking sheet with − / +**<br>![Booking sheet](docs/screenshots/05-booking-sheet.png) | **Sign in**<br>![Sign in](docs/screenshots/01-sign-in.png) |
| **Box office**<br>![Box office](docs/screenshots/08-box-office.png) | **New event**<br>![New event](docs/screenshots/09-new-event.png) |
| **Add seats**<br>![Add seats](docs/screenshots/10-add-seats.png) | **Every booking, with who made it**<br>![Booking overview](docs/screenshots/13-bookings.png) |
| **The bell: confirmations, cancellations, refunds**<br>![Notifications](docs/screenshots/20-notifications.png) | **The confirmation email**<br>![Booking confirmed email](docs/screenshots/24-email-confirmed.png) |
| **Box office › Emails: the outbox**<br>![Email outbox](docs/screenshots/22-emails.png) | **An email as the guest received it**<br>![Email preview](docs/screenshots/23-email-preview.png) |
| **On a phone**<br><img src="docs/screenshots/11-phone.png" width="260" alt="Nocturne on a phone"> <img src="docs/screenshots/12-phone-cards.png" width="260" alt="Event cards on a phone"> | **My tickets on a phone**<br><img src="docs/screenshots/14-phone-tickets.png" width="260" alt="My tickets on a phone"> <img src="docs/screenshots/21-phone-notifications.png" width="260" alt="Notifications on a phone"> |

Photographs: Wikimedia Commons contributors under CC BY, CC BY-SA and CC0 ([full credits](apps/web/public/covers/credits.json)).

## My AI Usage

**Tool:** [Claude Code](https://claude.com/claude-code), Anthropic's coding agent in the terminal, running Claude Opus models. It was used throughout the project, not only for boilerplate.

**How it was used**

- **Planning.** Turning the assessment PDF into a design, and later planning the move of the engine from Python to Express and PostgreSQL without changing the web app's contract: the same routes, the same snake_case JSON and the same problem documents, so the frontend kept working while the backend was replaced underneath it.
- **Tests first.** For each feature it wrote the failing tests from the brief's rules, ran them to confirm they failed for the right reason, then wrote the code that made them pass. The `test(...)` → `feat(...)` pairs on each feature branch are those steps.
- **The hard parts.** The guarded seat updates and the concurrency tests, the migration runner, the lock order shared by bookings, payments, webhooks and the sweeper, the payment state machine and its ledger, refunds that survive a gateway outage, late payments after a hold expired, Stripe webhook verification, Idempotency-Key replays, and the notification outbox with its retrying, lease-based email dispatcher.
- **Debugging.** For example a PostgreSQL type error in the booking insert (`operator is not unique: unknown * unknown`), a `#` in a password read as a comment by dotenv, tokens expiring when the test clock moved a day, and a check constraint that caught a late payment confirming an expired booking without clearing its expiry time. Each got a test before the fix.
- **Frontend and design.** The "house lights down" visual design, and for the rewrite the payment step, hold countdown, OTP step and payment states in that same style, then the notification bell, the box office outbox and the branded emails, all checked in a real browser.
- **DevOps and docs.** Dockerfiles, Nginx, Compose with migrations and backups, the GitHub Actions pipeline, the test report and these docs.

**How the output was checked**

Nothing was taken on trust. Every change ran through TypeScript (strict) and ESLint; the API suite against a real PostgreSQL database with coverage thresholds; the web suite; and the Playwright journeys against the real API. The payment engine was also driven by hand through the running app: a declined card, a bank challenge, a payment, a cancellation with a refund, and the ledger reading back each step in order. The backup and restore scripts were tested by wiping a database and restoring it.

**Co-author trailers.** Every commit of the Express and PostgreSQL rewrite ends with a one-line note on what Claude did and a `Co-authored-by: Claude` trailer, at the project owner's request. Earlier commits carry the trailer where Claude's part was largest.

**Reflection.** The agent made it practical to keep a strict red-green-refactor rhythm through a full engine swap, and to test what is usually skipped: real concurrency, real PostgreSQL, a payment gateway that fails, and webhooks that arrive twice or too late. It still needed direction. The choice of stack, database and payment providers came from the owner, the first visual design was judged too plain and redone, and the frontend was deliberately kept as it was so the rewrite could be checked against a UI that already worked.
