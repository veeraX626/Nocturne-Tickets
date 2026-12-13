-- People who use Nocturne: customers who book, admins who run the programme.
CREATE TABLE users (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email         text        NOT NULL CHECK (email = lower(email) AND length(email) <= 254),
  full_name     text        NOT NULL CHECK (length(full_name) BETWEEN 1 AND 80),
  password_hash text        NOT NULL,
  role          text        NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Emails are stored lower-cased, so this also makes them unique ignoring case.
CREATE UNIQUE INDEX users_email_key ON users (email);

-- Failed sign-ins, kept in the database so every API process shares one count.
CREATE TABLE login_failures (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key       text        NOT NULL,
  failed_at timestamptz NOT NULL
);
CREATE INDEX login_failures_key_time ON login_failures (key, failed_at);
