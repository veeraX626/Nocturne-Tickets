import { describe, expect, it } from "vitest";

import { loadConfig, parseDuration } from "../../src/config/env.js";

const base = {
  DATABASE_URL: "postgresql://u:p@localhost:5432/nocturne",
  JWT_SECRET: "a-development-secret-of-reasonable-length",
};

describe("configuration", () => {
  it("fills in sensible defaults for local development", () => {
    const config = loadConfig(base);
    expect(config.port).toBe(4000);
    expect(config.env).toBe("development");
    expect(config.jwt.expiresInSeconds).toBe(86_400);
    expect(config.bcryptRounds).toBe(12);
    expect(config.login).toEqual({ attempts: 10, windowSeconds: 900 });
    expect(config.payments.gateway).toBe("sandbox");
    expect(config.payments.holdMinutes).toBe(10);
    expect(config.payments.currency).toBe("inr");
  });

  it("splits the allowed browser origins", () => {
    const config = loadConfig({ ...base, CORS_ORIGIN: "http://a.test, http://b.test ," });
    expect(config.corsOrigins).toEqual(["http://a.test", "http://b.test"]);
  });

  it("refuses to start without a database", () => {
    expect(() => loadConfig({ JWT_SECRET: base.JWT_SECRET })).toThrow(/DATABASE_URL/);
  });

  it("refuses to use an in-memory or file database", () => {
    expect(() => loadConfig({ ...base, DATABASE_URL: "sqlite::memory:" })).toThrow(/PostgreSQL/);
  });

  it("refuses a short signing key in production", () => {
    expect(() => loadConfig({ ...base, NODE_ENV: "production", JWT_SECRET: "too-short" })).toThrow(/JWT_SECRET/);
  });

  it("refuses the example signing key in production", () => {
    expect(() =>
      loadConfig({ ...base, NODE_ENV: "production", JWT_SECRET: "change-me-to-a-long-random-secret-in-local-env" }),
    ).toThrow(/JWT_SECRET/);
  });

  it("needs Stripe keys before it will take payments through Stripe", () => {
    expect(() => loadConfig({ ...base, PAYMENT_GATEWAY: "stripe" })).toThrow(/STRIPE_SECRET_KEY/);
    const config = loadConfig({
      ...base,
      PAYMENT_GATEWAY: "stripe",
      STRIPE_SECRET_KEY: "sk_test_123",
      STRIPE_WEBHOOK_SECRET: "whsec_123",
    });
    expect(config.payments.gateway).toBe("stripe");
  });
});

describe("email configuration", () => {
  const base = { DATABASE_URL: "postgres://u:p@localhost:5432/db", JWT_SECRET: "a-development-secret-long-enough" };

  it("writes emails to files by default, from a Nocturne address", () => {
    const config = loadConfig(base);
    expect(config.email).toMatchObject({ transport: "file", outboxDir: "outbox", from: "Nocturne <tickets@nocturne.local>", dispatchSeconds: 5, maxAttempts: 6 });
  });

  it("needs an SMTP URL to send over SMTP", () => {
    expect(() => loadConfig({ ...base, EMAIL_TRANSPORT: "smtp" })).toThrow(/SMTP_URL/);
    expect(loadConfig({ ...base, EMAIL_TRANSPORT: "smtp", SMTP_URL: "smtp://mailpit:1025" }).email.smtpUrl).toBe("smtp://mailpit:1025");
    expect(() => loadConfig({ ...base, EMAIL_TRANSPORT: "smtp", SMTP_URL: "http://example.com" })).toThrow(/SMTP_URL/);
  });

  it("refuses a sender address that is not an email address", () => {
    expect(() => loadConfig({ ...base, EMAIL_FROM: "Nocturne" })).toThrow(/EMAIL_FROM/);
    expect(loadConfig({ ...base, EMAIL_FROM: "box-office@nocturne.app" }).email.from).toBe("box-office@nocturne.app");
  });

  it("refuses a time zone that does not exist", () => {
    expect(() => loadConfig({ ...base, DISPLAY_TIME_ZONE: "Mars/Olympus" })).toThrow(/DISPLAY_TIME_ZONE/);
  });
});

describe("parseDuration", () => {
  it.each([
    ["3600", 3600],
    ["45s", 45],
    ["30m", 1800],
    ["2h", 7200],
    ["1d", 86_400],
  ])("reads %s as %i seconds", (raw, seconds) => {
    expect(parseDuration(raw)).toBe(seconds);
  });

  it("rejects anything else", () => {
    expect(() => parseDuration("soon")).toThrow();
    expect(() => parseDuration("0")).toThrow();
  });
});
