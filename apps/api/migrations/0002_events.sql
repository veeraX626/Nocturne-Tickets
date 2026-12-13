-- The programme. Prices are whole paise (integers are exact); instants are UTC.
CREATE TABLE events (
  id              integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code            text        NOT NULL CHECK (code ~ '^[A-Z0-9][A-Z0-9-]{2,15}$'),
  name            text        NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  venue           text        NOT NULL CHECK (length(venue) BETWEEN 1 AND 160),
  category        text        NOT NULL CHECK (category IN ('concert', 'conference', 'sports', 'theatre', 'workshop', 'festival')),
  description     text        NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
  starts_at       timestamptz NOT NULL,
  price_paise     integer     NOT NULL CHECK (price_paise BETWEEN 0 AND 100000000),
  -- capacity = every seat ever offered; seats_available = what is left to sell.
  seats_available integer     NOT NULL CHECK (seats_available >= 0),
  capacity        integer     NOT NULL CHECK (capacity >= seats_available),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  -- Deleting an event withdraws it: bookings keep pointing at a real row.
  withdrawn_at    timestamptz
);

-- Codes are unique among live events only, so a withdrawn event's code can be reused.
CREATE UNIQUE INDEX events_live_code_key ON events (code) WHERE withdrawn_at IS NULL;
CREATE INDEX events_live_starts_at ON events (starts_at) WHERE withdrawn_at IS NULL;
CREATE INDEX events_category ON events (category);
