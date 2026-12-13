# Nocturne API reference

Base path `/api`. JSON in and out, snake_case keys, UTF-8. Prices are rupees as JSON numbers (`1250` or `1250.5`); internally they are whole paise. Instants are ISO 8601 with an offset (`2027-01-15T19:30:00+05:30`); responses use UTC (`…Z`).

Every route except `GET /health`, `POST /auth/register`, `POST /auth/login` and the gateway webhook needs `Authorization: Bearer <access_token>`.

## Errors

Every error is an [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) problem document (`Content-Type: application/problem+json`). `type` is stable and safe to branch on; `detail` is a sentence a person can read. Some problems carry extra fields.

```json
{ "type": "urn:nocturne:problem:not-enough-seats", "title": "Conflict", "status": 409,
  "detail": "Only 3 seats are left for RAGA-MID.", "seats_available": 3, "requested": 5 }
```

Validation failures are `422` with `errors: [{ field, message }]`. Nested fields use dots (`card.number`).

| Status | `type` suffix | When |
| --- | --- | --- |
| 400 | `malformed-json`, `invalid-signature` | unreadable body; a webhook whose signature does not verify |
| 401 | `unauthenticated` | no token, an expired or tampered token, or the account is gone |
| 402 | `payment-declined` (+ `decline_code`), `otp-incorrect` (+ `attempts_left`), `authentication-failed` | the card or the bank said no |
| 403 | `forbidden` | a guest on an admin route; someone else cancelling your booking |
| 404 | `not-found` | unknown ids, and other people's bookings and payments |
| 409 | `event-code-taken`, `email-taken`, `not-enough-seats`, `sold-out`, `event-started`, `already-cancelled`, `hold-expired`, `already-paid`, `payment-closed`, `no-challenge`, `use-hosted-checkout` (+ `checkout_url`), `idempotency-in-progress`, `email-not-failed` | the request is fine but the state does not allow it |
| 413 / 415 | `payload-too-large`, `unsupported-media-type` | |
| 422 | `invalid-request`, `idempotency-key-reused` | field errors; the same Idempotency-Key sent with a different request |
| 429 | `too-many-attempts` (+ `Retry-After` header) | too many wrong passwords |
| 502 | `payment-gateway-unavailable` | the gateway could not be reached; nothing was charged |
| 503 | `database-unreachable` | from `/health` |

## Idempotency-Key

`POST /events/{id}/book` and `POST /payments/{id}/confirm` accept an `Idempotency-Key` header (1–255 visible ASCII characters; the web app sends a UUID per attempt). The first request with a key is processed and its response stored; a retry with the same key and the same request gets that stored response back with `Idempotent-Replayed: true`, so a dropped connection never holds seats or charges twice. Keys are per account and kept for 24 hours. A retry while the first request is still running gets `409 idempotency-in-progress`; the same key with a different body or path gets `422 idempotency-key-reused`; a `5xx` is not stored, so the client may retry.

## Health

`GET /health` → `200 {"status":"ok","database":"reachable"}`, or `503` if PostgreSQL does not answer.

## Accounts

| Route | Body | Answer |
| --- | --- | --- |
| `POST /auth/register` | `{full_name, email, password}`: password 8–128 characters | `201` session. Every new account is a guest |
| `POST /auth/login` | `{email, password}` | `200` session; `401` for a wrong password or unknown email alike; `429` after 10 misses in 15 minutes |
| `GET /auth/me` | | the account |

A session is `{access_token, token_type: "bearer", expires_in, user: {id, full_name, email, is_admin}}`.

## Events

| Route | Who | Notes |
| --- | --- | --- |
| `GET /events` | signed in | upcoming events, soonest first; admins may pass `include_past=true` |
| `GET /events/search` | signed in | see below |
| `GET /events/{id}` | signed in | |
| `POST /events` | admin | `201` + `Location` |
| `PUT /events/{id}` | admin | replaces the descriptive fields; seat counts change only through bookings and add-seats |
| `DELETE /events/{id}` | admin | withdraws the event (`204`); its bookings are cancelled, paid ones refunded, holds voided |
| `POST /events/{id}/add-seats` | admin | `{seats}`; refused once the event has started |

An event: `{id, code, name, venue, category, description, starts_at, price, seats_available, capacity}`. Categories: `concert`, `conference`, `sports`, `theatre`, `workshop`, `festival`. A new event needs `code` (unique among live events, ignoring case), `name`, `venue`, `category`, `starts_at` (in the future), `price` (≥ 0, whole paise), `seats_available` (≥ 1) and optionally `description`.

**Search** takes any of `q` (name, venue or code), `name`, `venue`, `category` (repeat for several), `date_from`, `date_to`, `price_min`, `price_max`. A bare date (`2027-01-15`) means that whole UTC day; otherwise give an instant with an offset. Ranges are inclusive and must not run backwards. Text matching is case-insensitive and treats `%` and `_` literally. Past and withdrawn events never match.

## Bookings

| Route | Who | Notes |
| --- | --- | --- |
| `POST /events/{id}/book` | signed in | `{tickets}`: a whole number ≥ 1 and ≤ seats left. `201` booking. Honours `Idempotency-Key` |
| `GET /bookings/me` | signed in | your bookings, newest first |
| `GET /bookings/{id}` | the booker or an admin | `404` for anyone else |
| `GET /bookings` | admin | `{items, total, limit, offset}`; filters `event_id`, `status`, `q` (reference, guest name or email); `limit` 1–100 (default 50), `offset` |
| `POST /bookings/{id}/cancel` | the booker | before the event starts; once |

A booking:

```json
{
  "id": 41, "reference": "K7QF-2MXD", "tickets": 2, "unit_price": 1250, "total_price": 2500,
  "status": "pending", "booked_at": "2026-12-12T16:54:00.000Z",
  "hold_expires_at": "2026-12-12T17:04:00.000Z", "cancelled_at": null, "cancellable": true,
  "event": { "id": 7, "code": "RAGA-MID", "name": "Ragas After Midnight", "venue": "…", "category": "concert",
             "starts_at": "…", "withdrawn": false },
  "payment": {
    "id": 12, "status": "requires_payment", "gateway": "sandbox", "gateway_ref": "sbx_pi_…",
    "amount": 2500, "currency": "inr", "checkout_url": null,
    "card_brand": null, "card_last4": null, "failure_message": null, "refunded_amount": 0, "next_action": null
  }
}
```

Booking `status`: `pending` (seats held until `hold_expires_at`), `confirmed`, `cancelled`, `expired` (the hold ran out unpaid; the seats went back on sale). A pending booking whose hold has passed reads as `expired` straight away. Free events are `confirmed` at once with `payment: null`. In the overview, each item also has `guest: {id, full_name, email}`.

Cancelling a `pending` booking voids its payment; cancelling a `confirmed` one refunds it in full. The answer shows the payment as `refunded`, or `refund_pending` if the gateway could not be reached (the sweeper retries).

## Payments

Payment `status`: `requires_payment` → (`requires_action`) → `succeeded` → `refund_pending` → `refunded`, or `canceled` when a hold is voided or expires.

| Route | Who | Notes |
| --- | --- | --- |
| `POST /payments/{id}/confirm` | the booker | `{card: {number, exp_month, exp_year, cvc, holder?}}` or `{otp}`. Returns the booking. Honours `Idempotency-Key` |
| `POST /payments/{id}/sync` | the booker | asks the gateway how the payment stands and settles the booking; used on return from Stripe |
| `GET /payments/{id}/ledger` | admin | `[{id, kind, amount, gateway_ref, detail, created_at}]` in order; `kind` is `charge`, `decline`, `challenge`, `refund` or `void` |
| `POST /payments/webhooks/stripe` | Stripe | raw body, `Stripe-Signature` header; `200 {received: true}` |

**Sandbox gateway.** `number` must pass the Luhn check and the expiry must not have passed (`422` otherwise). The test cards are listed in the [README](../README.md#payments). When the answer is `requires_action`, `payment.next_action` is `{type: "otp", message}`; send `{otp}` next. Three wrong passwords end the challenge (`402 authentication-failed`) and the guest can try a card again.

**Stripe gateway.** Booking returns `payment.checkout_url`, Stripe's hosted page; card details sent to `/confirm` are refused with `409 use-hosted-checkout`. Stripe sends the guest back to `PUBLIC_WEB_URL/tickets?payment={id}`, where the app calls `/sync`. `checkout.session.completed` and `async_payment_succeeded` settle the payment; `checkout.session.expired` and `async_payment_failed` expire the hold. Each webhook event id is applied once.

**Late payments.** If money arrives after a hold expired, the booking is confirmed again if its seats can still be taken, and refunded at once if they cannot.

## Notifications

Everything that happens to your bookings, newest first. Each is written in the same transaction as the change it describes, and once per fact.

`kind` is `welcome`, `booking_confirmed`, `hold_expired`, `booking_cancelled`, `refund_issued` or `event_withdrawn`.

```json
{ "id": 87, "kind": "booking_confirmed", "title": "Booking K7QF-2MXD confirmed",
  "body": "2 tickets for Ragas After Midnight, Mon 15 Feb, 7:30 pm.", "booking_id": 42,
  "link": "/tickets", "read_at": null, "created_at": "2026-12-12T18:20:00.000Z" }
```

| Route | Who | Notes |
| --- | --- | --- |
| `GET /notifications` | signed in | `{items, unread}`. `limit` 1–100 (default 20); `before={id}` for the page after the last item you have |
| `GET /notifications/unread-count` | signed in | `{unread}` |
| `POST /notifications/{id}/read` | the recipient | the notification with `read_at` set; repeating it keeps the first time. Anyone else's id is `404` |
| `POST /notifications/read-all` | signed in | `{unread: 0}` |

## Emails (box office)

Each notification also queues an email. A dispatcher sends queued emails every `EMAIL_DISPATCH_SECONDS`, retrying a failure after 30 s, 1 min, 2 min… (at most an hour) and giving up after `EMAIL_MAX_ATTEMPTS`.

`status` is `queued` → `sending` → `sent`, or back to `queued` with `last_error` and a later `next_attempt_at`, or `failed`.

```json
{ "id": 311, "kind": "booking_confirmed", "to_address": "mira@example.com", "to_name": "Mira Kapoor",
  "subject": "Your tickets for Ragas After Midnight · K7QF-2MXD", "status": "sent", "attempts": 1,
  "next_attempt_at": "2026-12-12T18:20:00.000Z", "last_error": null,
  "message_id": "<0c1e…@nocturne.local>", "created_at": "2026-12-12T18:20:00.000Z", "sent_at": "2026-12-12T18:20:04.000Z" }
```

| Route | Who | Notes |
| --- | --- | --- |
| `GET /emails` | admin | `{items, total, limit, offset}`, newest first, without bodies. `status` filter; `limit` 1–100 (default 25), `offset` |
| `GET /emails/{id}` | admin | adds `text_body` and `html_body` |
| `POST /emails/{id}/retry` | admin | a `failed` email back to `queued` with `attempts: 0`; anything else is `409 email-not-failed` |

Every email carries `X-Nocturne-Email: {id}` and `Auto-Submitted: auto-generated` headers.

