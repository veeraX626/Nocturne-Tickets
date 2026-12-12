# Test report

Generated on 13 December 2026 on Windows 11 with Node.js and a local PostgreSQL 16 server. Full outputs:
[`test-report/api-vitest.txt`](test-report/api-vitest.txt),
[`test-report/web-vitest.txt`](test-report/web-vitest.txt) and
[`test-report/e2e-playwright.txt`](test-report/e2e-playwright.txt).

| Suite | Runner | Tests | Result | Coverage |
| --- | --- | --- | --- | --- |
| API (`apps/api`) | Vitest 5 + Supertest, against PostgreSQL (`nocturne_test`) | 224 in 18 files | all passed | 94.3% statements, 81.6% branches, 94.7% functions, 95.9% lines (floors 90 / 80 / 90 / 90) |
| Web (`apps/web`) | Vitest 5 + Testing Library + MSW | 109 in 14 files | all passed | 92.8% statements, 87.5% branches, 89.8% functions, 93.4% lines |
| End to end (`tests/e2e`) | Playwright: browser → Vite → Express → PostgreSQL (`nocturne_e2e`), nothing mocked | 15 (11 desktop, 4 phone) | all passed | |

In CI the same suites run against `postgres:16-alpine`, followed by a Docker Compose smoke test that also checks a welcome email reaches Mailpit over SMTP.

## What the API suite covers

| File | Tests | Covers |
| --- | --- | --- |
| `unit/config.test.ts` | 17 | defaults, origins, a missing or non-PostgreSQL database refused, weak or example signing keys refused in production, Stripe keys required for Stripe, duration parsing, email defaults, `SMTP_URL` required for SMTP and only `smtp://` / `smtps://`, `EMAIL_FROM` must be an address, unknown time zones refused |
| `unit/security.test.ts` | 6 | bcrypt hashing in which every character of a long passphrase counts, tokens that name the user and their lifetime, expired, tampered, foreign-key and `none`-algorithm tokens refused |
| `unit/sandbox-gateway.test.ts` | 13 | Luhn and brand checks; each test card's answer (approved, declined, insufficient funds, expired, wrong CVC, challenge, unsupported); the one-time password; refunds |
| `unit/email-templates.test.ts` | 9 | every kind of message in the app and by email, the ticket card and amounts, the card a refund goes to or "nothing was charged", dates in the display time zone, guest-supplied text HTML-escaped, a plain-text twin for each |
| `unit/email-senders.test.ts` | 4 | the SMTP sender delivering a multipart message to a real SMTP server with the `Auto-Submitted` and outbox headers, a refused recipient and an unreachable server rejecting, the file sender writing one `.eml` file |
| `unit/stripe-gateway.test.ts` | 7 | the Checkout Session request (line items, metadata, return URLs, idempotency key), reading open, paid and expired sessions, refunds through the payment intent, webhook signatures verified, forged and unsigned ones refused |
| `integration/shell.test.ts` | 6 | health with a database round trip and 503 without, problem documents for unknown routes and bad JSON, security headers, CORS for the configured origin only |
| `integration/migrations.test.ts` | 5 | migrations in order and recorded, idempotent, pending list, a failing migration rolled back, an edited migration refused |
| `integration/auth.test.ts` | 16 | registration as a guest only, a bcrypt hash stored, unique emails ignoring case (one of two simultaneous sign-ups wins), validation, sign-in, the same answer for a wrong password and an unknown email, the throttle (429 until the window passes, reset by a success), `/me`, garbage and expired tokens, a deleted account losing access at once |
| `integration/events.test.ts` | 20 | admin-only scheduling, replacing and withdrawing, unique codes ignoring case and their reuse after withdrawal, no start in the past, no fractions of a paisa, upcoming-only listing with past events for admins, details replaced but never seat counts |
| `integration/search.test.ts` | 18 | text, name, venue, one or more categories, whole-day and exact-instant date ranges, price ranges, every filter combined, `%` and `_` taken literally, started and withdrawn events excluded, backwards ranges, unknown categories and parameters and date-times without an offset refused |
| `integration/bookings.test.ts` | 32 | holds for priced events and instant confirmation for free ones, price snapshot, whole-number tickets, seats left, sold out, started, add seats (including concurrent additions), my bookings, owner-only reads, the paged overview with filters, owner-only cancellation once and before the start, withdrawal, **100 buyers for 10 seats get exactly 10**, five simultaneous cancels return seats once |
| `integration/payments.test.ts` | 22 | opening a payment and releasing the hold if the gateway is down, charging a card, card data never stored, declines keeping the hold, invalid cards, the one-time password and its three tries, owner-only, no double charge on a double click, holds expiring (and reading as expired before the sweeper), the sweeper, voids, full refunds, refunds retried after a gateway outage, withdrawal refunding and voiding, the admin ledger |
| `integration/payments-stripe.test.ts` | 11 | hosted checkout instead of card details, signed webhooks confirming once despite redelivery, forged signatures refused, sync on return, expired sessions, closing a session on cancel, refunds through Stripe, late payments re-taking seats or refunded |
| `integration/idempotency.test.ts` | 9 | replaying a booking and a payment, new keys book again, a reused key with a different request refused, keys per account, refusals replayed too, a burst with one key lets one through, keys forgotten after a day, key validation |
| `integration/notifications.test.ts` | 15 | a welcome on joining; confirmations for free and paid bookings; a lapsed hold; a cancellation with its refund line; the refund when it settles; withdrawal telling every guest; one notification and one email per fact despite a doubled webhook; nothing for a declined card; the inbox newest first with paging, unread counts, marking one or all read, other people's notifications `404` |
| `integration/email-delivery.test.ts` | 9 | queued emails sent and recorded with their Message-ID; retries after 30 s then 1 min; `failed` after the last attempt and left alone; two dispatchers at once send each email once; a stalled send taken back after its lease; a booking's email delivered; the admin outbox list, filter, detail and **Send again**, `409` for an email that has not failed, `403` / `401` |
| `integration/seed.test.ts` | 5 | the admin and the demo programme in an empty database, dates in Indian time, safe to repeat, an existing catalogue left alone |

## What the web suite covers

| File | Tests | Covers |
| --- | --- | --- |
| `lib/money.test.ts` | 5 | rupee formatting with Indian grouping, "Free", paise-exact totals |
| `lib/countdown.test.ts` | 3 | days, hours, minutes and seconds to the doors; stops at zero |
| `lib/covers.test.ts` | 3 | a fixed photograph for demo events, a stable pick by category for new ones |
| `lib/http.test.ts` | 10 | bearer token, query strings, JSON bodies, 204, problem documents to `ProblemError`, field errors, session expiry, network failure |
| `features/booking/rules.test.ts` | 13 | bookable / sold out / started, seat tone, − / + stepper bounds |
| `features/booking/Checkout.test.tsx` | 12 | the hold countdown, paying with a card (and an Idempotency-Key per request), the one-tap test card, a decline then a retry, the one-time password, an expired hold, free events, the Stripe link; finishing payment from My tickets, paid and refunded lines, the return from Stripe, expired holds on the Cancelled shelf |
| `features/programme/timeline.test.ts` | 5 | grouping by local day and month across a time-zone midnight, Today / Tomorrow |
| `features/programme/filters.test.ts` | 6 | filters to and from the address bar, mapping to the search API |
| `app/App.test.tsx` | 9 | sign in, show / hide password, a 429 lock-out explained, join with field errors, sign out, expired session, admin-only routes |
| `features/programme/ProgrammePage.test.tsx` | 11 | listing, Book disabled when sold out or started, filters, shared links, booking and paying with the stepper, server refusals |
| `features/tickets/MyTicketsPage.test.tsx` | 7 | passes, inline cancel confirmation, non-cancellable and withdrawn bookings, the shelves, the account card, the empty state |
| `features/notifications/NotificationBell.test.tsx` | 10 | the unread badge in the bell's name, the panel newest first with "3 min ago" and unread marks, opening one marks it read and follows its link, mark all read, the empty state, Escape returning focus to the bell, Show earlier, a refresh straight after booking, admins too |
| `features/boxoffice/EmailsPanel.test.tsx` | 5 | the outbox with status, attempts and the delivery error, the status filter, Send again, the HTML / plain-text preview, the empty state |
| `features/boxoffice/BoxOfficePage.test.tsx` | 10 | scheduling, duplicate codes, editing, adding seats, deleting; the booking overview with guest details, filters, paging |

## What the end-to-end suite covers

| Spec | Projects | Covers |
| --- | --- | --- |
| `guest.spec.ts` | desktop, phone | join, book two seats (held at once in the database), pay with the test card, the reference and "Paid with Visa" in My tickets, cancel, the refund line, seats back, the Cancelled tab |
| `guest.spec.ts` | desktop | a guest cannot open the box office, and the API answers 403 / 401 |
| `guest.spec.ts` | desktop, phone | no page is wider than a phone screen |
| `payment.spec.ts` | desktop | a declined card, a wrong then right one-time password, the ticket, cancel and refund, and the ledger reading `decline, challenge, charge, refund` |
| `payment.spec.ts` | desktop | a held booking paid later through **Complete payment** on My tickets |
| `payment.spec.ts` | desktop | an `Idempotency-Key` retry over real HTTP books once |
| `admin.spec.ts` | desktop | schedule an event, add seats, see a paid booking with the guest and total, delete the event, the guest keeps a cancelled record |
| `admin.spec.ts` | desktop, phone | the box office fits a phone |
| `notifications.spec.ts` | desktop, phone | join (a welcome in the bell), book and pay, the confirmation appears without a reload, opening it marks it read and goes to My tickets, the outbox shows both emails sent, and the `.eml` file holds the reference |
| `notifications.spec.ts` | desktop | the box office finds a new guest's welcome email sent in the Emails tab and previews its HTML and plain text |
| `race.spec.ts` | desktop | 40 guests race for 5 seats over real HTTP: exactly five bookings, 35 refusals, zero seats left |

## Re-running

```bash
npm run coverage --workspace apps/api
npm run coverage --workspace apps/web
E2E_CHANNEL=msedge npm run test:e2e
```
