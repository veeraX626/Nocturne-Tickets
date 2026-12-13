-- Bookings: who holds which seats for which event, at what price.
CREATE TABLE bookings (
  id                integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Read out at the door: no 0/O or 1/I.
  reference         text        NOT NULL UNIQUE CHECK (reference ~ '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
  user_id           integer     NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  event_id          integer     NOT NULL REFERENCES events (id) ON DELETE RESTRICT,
  tickets           integer     NOT NULL CHECK (tickets >= 1),
  -- The price when booked; later price changes do not touch it.
  unit_price_paise  integer     NOT NULL CHECK (unit_price_paise >= 0),
  total_price_paise integer     NOT NULL,
  status            text        NOT NULL CHECK (status IN ('confirmed', 'cancelled')),
  booked_at         timestamptz NOT NULL,
  cancelled_at      timestamptz,
  CONSTRAINT bookings_total_matches CHECK (total_price_paise = unit_price_paise * tickets),
  CONSTRAINT bookings_cancelled_has_time CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL))
);

CREATE INDEX bookings_user_newest ON bookings (user_id, booked_at DESC, id DESC);
CREATE INDEX bookings_event ON bookings (event_id);
CREATE INDEX bookings_newest ON bookings (booked_at DESC, id DESC);
