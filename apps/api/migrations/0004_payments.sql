-- Payments: a priced booking starts as a seat hold ("pending") and is
-- confirmed only once its payment succeeds. Unpaid holds expire.
ALTER TABLE bookings DROP CONSTRAINT bookings_status_check;
ALTER TABLE bookings DROP CONSTRAINT bookings_cancelled_has_time;
ALTER TABLE bookings
  ADD COLUMN hold_expires_at timestamptz,
  ADD COLUMN confirmed_at    timestamptz,
  ADD COLUMN expired_at      timestamptz;
UPDATE bookings SET confirmed_at = booked_at;
ALTER TABLE bookings
  ADD CONSTRAINT bookings_status_check CHECK (status IN ('pending', 'confirmed', 'cancelled', 'expired')),
  ADD CONSTRAINT bookings_pending_has_hold CHECK (status <> 'pending' OR hold_expires_at IS NOT NULL),
  ADD CONSTRAINT bookings_cancelled_has_time CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL)),
  ADD CONSTRAINT bookings_expired_has_time CHECK ((status = 'expired') = (expired_at IS NOT NULL));
CREATE INDEX bookings_lapsing_holds ON bookings (hold_expires_at) WHERE status = 'pending';

CREATE TABLE payments (
  id                  integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id          integer     NOT NULL UNIQUE REFERENCES bookings (id) ON DELETE RESTRICT,
  gateway             text        NOT NULL CHECK (gateway IN ('sandbox', 'stripe')),
  -- The gateway's id for this payment (sandbox intent or Stripe Checkout Session) ...
  gateway_ref         text,
  -- ... and for the money actually captured (needed to refund it).
  gateway_payment_ref text,
  amount_paise        integer     NOT NULL CHECK (amount_paise > 0),
  currency            text        NOT NULL CHECK (currency ~ '^[a-z]{3}$'),
  status              text        NOT NULL CHECK (status IN (
                        'requires_payment', 'requires_action', 'succeeded', 'canceled', 'refund_pending', 'refunded')),
  checkout_url        text,
  card_brand          text,
  card_last4          text CHECK (card_last4 ~ '^[0-9]{4}$'),
  failure_code        text,
  failure_message     text,
  challenge_attempts  integer     NOT NULL DEFAULT 0,
  refunded_paise      integer     NOT NULL DEFAULT 0 CHECK (refunded_paise BETWEEN 0 AND amount_paise),
  created_at          timestamptz NOT NULL,
  updated_at          timestamptz NOT NULL,
  succeeded_at        timestamptz,
  refunded_at         timestamptz
);
CREATE UNIQUE INDEX payments_gateway_ref_key ON payments (gateway, gateway_ref) WHERE gateway_ref IS NOT NULL;
CREATE INDEX payments_refunds_due ON payments (updated_at) WHERE status = 'refund_pending';

-- Append-only ledger of every money movement and attempt. Never updated.
CREATE TABLE payment_transactions (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  payment_id   integer     NOT NULL REFERENCES payments (id) ON DELETE RESTRICT,
  kind         text        NOT NULL CHECK (kind IN ('charge', 'decline', 'challenge', 'refund', 'void')),
  amount_paise integer     NOT NULL CHECK (amount_paise >= 0),
  gateway_ref  text,
  detail       jsonb       NOT NULL DEFAULT '{}'::jsonb,
  created_at   timestamptz NOT NULL
);
CREATE INDEX payment_transactions_by_payment ON payment_transactions (payment_id, id);

-- Webhook deliveries already processed, so a redelivery is ignored.
CREATE TABLE webhook_events (
  gateway     text        NOT NULL,
  event_id    text        NOT NULL,
  type        text        NOT NULL,
  received_at timestamptz NOT NULL,
  PRIMARY KEY (gateway, event_id)
);
