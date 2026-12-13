-- Pre-deploy essentials: Razorpay as a gateway, one ticket per seat with a
-- signed QR token, door check-in, and a payment_failed notification.
-- Written to be safe to re-run and to keep every existing booking valid.

-- Payments: Razorpay joins the sandbox and Stripe.
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_gateway_check;
ALTER TABLE payments ADD CONSTRAINT payments_gateway_check CHECK (gateway IN ('sandbox', 'stripe', 'razorpay'));

-- Bookings: the currency they were priced in, and when they last changed.
-- (Held bookings already carry status 'pending' and hold_expires_at; retried
-- requests are de-duplicated per account by idempotency_keys.)
ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS currency   text        NOT NULL DEFAULT 'inr' CHECK (currency ~ '^[a-z]{3}$'),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Tickets: one row per seat of a confirmed booking.
CREATE TABLE IF NOT EXISTS tickets (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id    integer     NOT NULL REFERENCES bookings (id) ON DELETE RESTRICT,
  event_id      integer     NOT NULL REFERENCES events (id) ON DELETE RESTRICT,
  seat_number   integer     NOT NULL CHECK (seat_number >= 1),
  ticket_code   text        NOT NULL UNIQUE CHECK (ticket_code ~ '^NCT-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
  -- ticket_code + "." + HMAC-SHA256(QR_SECRET, ticket_code), base64url: what the QR encodes.
  qr_token      text        NOT NULL UNIQUE,
  status        text        NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'checked_in', 'cancelled')),
  checked_in_at timestamptz,
  checked_in_by integer     REFERENCES users (id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id, seat_number),
  CONSTRAINT tickets_checked_in_has_time CHECK ((status = 'checked_in') = (checked_in_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS tickets_by_event_status ON tickets (event_id, status);

-- Notifications: a declined payment is news too.
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'welcome', 'booking_confirmed', 'hold_expired', 'booking_cancelled', 'refund_issued', 'event_withdrawn', 'payment_failed'));
