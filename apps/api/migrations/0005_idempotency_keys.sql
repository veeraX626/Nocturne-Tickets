-- Responses remembered per account and Idempotency-Key, so a retried request
-- replays the first answer instead of booking or charging twice.
CREATE TABLE idempotency_keys (
  user_id       integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  key           text        NOT NULL CHECK (length(key) BETWEEN 1 AND 255),
  request_hash  text        NOT NULL,
  -- NULL while the first request is still being handled.
  status_code   integer,
  content_type  text,
  location      text,
  response_body text,
  created_at    timestamptz NOT NULL,
  completed_at  timestamptz,
  PRIMARY KEY (user_id, key)
);
CREATE INDEX idempotency_keys_age ON idempotency_keys (created_at);
