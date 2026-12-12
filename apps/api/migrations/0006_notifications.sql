-- In-app notifications and the email outbox. Both are written in the same
-- transaction as the change they describe; a worker sends the emails later.

CREATE TABLE notifications (
  id          bigserial   PRIMARY KEY,
  user_id     integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind        text        NOT NULL CHECK (kind IN (
                'welcome', 'booking_confirmed', 'hold_expired', 'booking_cancelled', 'refund_issued', 'event_withdrawn')),
  title       text        NOT NULL,
  body        text        NOT NULL,
  booking_id  integer     REFERENCES bookings (id) ON DELETE SET NULL,
  link        text,
  -- One notification per fact, however many times the code path runs.
  dedupe_key  text        NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL,
  read_at     timestamptz
);
CREATE INDEX notifications_by_user ON notifications (user_id, id DESC);
CREATE INDEX notifications_unread ON notifications (user_id) WHERE read_at IS NULL;

CREATE TABLE email_outbox (
  id              bigserial   PRIMARY KEY,
  user_id         integer     REFERENCES users (id) ON DELETE SET NULL,
  kind            text        NOT NULL,
  to_address      text        NOT NULL,
  to_name         text        NOT NULL,
  subject         text        NOT NULL,
  text_body       text        NOT NULL,
  html_body       text        NOT NULL,
  dedupe_key      text        NOT NULL UNIQUE,
  status          text        NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed')),
  attempts        integer     NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL,
  locked_until    timestamptz,
  last_error      text,
  message_id      text,
  created_at      timestamptz NOT NULL,
  sent_at         timestamptz,
  CONSTRAINT email_outbox_sent_has_time CHECK ((status = 'sent') = (sent_at IS NOT NULL))
);
CREATE INDEX email_outbox_due ON email_outbox (next_attempt_at) WHERE status IN ('queued', 'sending');
