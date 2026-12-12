# Architecture

Nocturne is two applications in one npm workspace: `apps/api`, an Express 5 API in TypeScript on PostgreSQL 16, and `apps/web`, a React single-page app. In development Vite serves the app and proxies `/api`; in Docker, Nginx does both.

## The API in layers

```
HTTP            routes  ─  Zod validators  ─  presenters  ─  middleware (authenticate, idempotency, errors)
                   │
Services        AuthService · CatalogueService · BookingService · PaymentService · HoldSweeper
                   │                │                    │
Ports           UnitOfWork (repositories)   PaymentGateway   Clock · PasswordHasher · TokenService
                   │                              │
Adapters        pg repositories + PgUnitOfWork    SandboxGateway · StripeGateway
                   │
                PostgreSQL 16
```

- **Routes** only translate HTTP: parse with a Zod schema, call one service method, present the result. They never touch SQL.
- **Services** hold the business rules. They receive their collaborators through the constructor and depend on interfaces (`src/repositories/ports.ts`, `src/payments/gateway.ts`), so tests can give them a fixed clock or a gateway that fails on purpose.
- **The unit of work** hands a service a set of repositories bound either to the pool or to one transaction (`uow.transaction(async (repos) => …)`). Everything inside commits or rolls back together.
- **`container.ts`** is the composition root: it reads the configuration, picks the gateway (`PAYMENT_GATEWAY`), builds every service once, and connects the listeners (withdrawing an event voids and refunds its bookings).
- **Errors** are thrown as `Problem` values from anywhere and turned into problem documents by one error handler. Express 5 forwards rejected promises, so routes have no try/catch. PostgreSQL unique violations become a `DuplicateError` in the repository layer and a `409` in the service.

## Data model

| Table | Holds |
| --- | --- |
| `users` | accounts; email unique ignoring case; `is_admin` |
| `login_failures` | one row per wrong password, for the sliding-window throttle |
| `events` | the programme; `price_paise`, `seats_available`, `capacity`; `withdrawn_at` for soft delete; the partial unique index `events_live_code_key` on live codes |
| `bookings` | `reference`, `tickets`, unit and total price in paise, `status` (`pending`, `confirmed`, `cancelled`, `expired`), `hold_expires_at`, `confirmed_at`, `cancelled_at`, `expired_at`; check constraints keep the times in step with the status |
| `payments` | one per priced booking: gateway, gateway reference, amount, currency, status, card brand and last four, challenge attempts, refunded amount |
| `payment_transactions` | the append-only ledger: `charge`, `decline`, `challenge`, `refund`, `void` |
| `webhook_events` | gateway event ids already applied, so a redelivery is a no-op |
| `idempotency_keys` | per account and key: a hash of the request and the stored response |
| `schema_migrations` | applied migrations with their checksums |

Migrations are plain SQL files in `apps/api/migrations`, applied in name order, each in its own transaction, under a PostgreSQL advisory lock. An applied file whose checksum changed is refused, and the server will not start while any migration is pending.

## Seats and concurrency

Seats move only through guarded statements that check the rule at the moment of writing:

```sql
UPDATE events SET seats_available = seats_available - $2, updated_at = $3
 WHERE id = $1 AND withdrawn_at IS NULL AND starts_at > $3 AND seats_available >= $2
RETURNING *;
```

If no row comes back, the service reads the event once more to say why (sold out, not enough left, started). There is no read-then-write window, so 100 simultaneous buyers for 10 seats produce exactly 10 bookings.

Anything that changes a booking together with its event or payment locks rows in one order: **booking, then event, then payment** (`SELECT … FOR UPDATE OF b, e`). Cancels, payments, webhooks and the sweeper all follow it, so they wait for each other instead of deadlocking. The sweeper uses `FOR UPDATE SKIP LOCKED`, so it skips a hold a guest is paying for right now.

## The payment engine

```mermaid
sequenceDiagram
  participant W as Web app
  participant A as API
  participant D as PostgreSQL
  participant G as Gateway
  W->>A: POST /events/7/book {tickets: 2} (Idempotency-Key)
  A->>D: take seats, insert booking (pending, hold 10 min) + payment
  A->>G: open intent (idempotency key per payment)
  A-->>W: 201 booking with payment
  W->>A: POST /payments/12/confirm {card}
  A->>D: lock booking, event, payment; check state
  A->>G: charge card
  G-->>A: succeeded / declined / requires_action
  A->>D: update payment + booking, append ledger entry (one transaction)
  A-->>W: booking (confirmed, or next_action otp)
```

- **Holds.** A priced booking is `pending` with `hold_expires_at = now + HOLD_MINUTES`. Its seats are already taken, so payment can never oversell. The `HoldSweeper` runs every `HOLD_SWEEP_SECONDS`: it expires lapsed holds, returns their seats, voids their payments, and retries refunds that are still owed.
- **Gateway port.** `createIntent`, `chargeCard`, `verifyChallenge`, `retrieve`, `refund`, `cancel`, `parseWebhook`. The sandbox implements card charging and one-time passwords; Stripe implements hosted checkout, retrieval and signed webhooks. Services never know which one they have.
- **Outside the transaction.** Calls that may be slow or fail (opening an intent, refunding, closing a Stripe session) happen after the database work commits. If opening fails, the hold is released and the guest gets `502`; if a refund fails, the payment stays `refund_pending` and the sweeper tries again with the same idempotency key, so the gateway never refunds twice.
- **Late money.** A payment that succeeds after its hold expired goes through `settle`: if the seats can be taken again the booking is confirmed, otherwise the payment is refunded straight away.
- **Ledger.** Every charge, decline, challenge, refund and void is a row in `payment_transactions`, written in the same transaction as the state change it records.

## The web app

The web app is the original Nocturne frontend. For the new engine it gained:

- `features/booking/PaymentStep.tsx`: the hold countdown, card form, test-card fill, one-time-password step, decline messages, the expired-hold state and the Stripe link, used both in the booking sheet and in **Complete payment** on My tickets;
- the `pending` and `expired` statuses, payment lines and refund lines on My tickets and in the box office;
- an `Idempotency-Key` on booking and paying, and a check with the API on return from Stripe.

Its HTTP client turns every problem document into a `ProblemError` with the slug, field errors and extra fields, which is how screens show the server's own sentence and branch on `hold-expired` or `payment-declined`.
