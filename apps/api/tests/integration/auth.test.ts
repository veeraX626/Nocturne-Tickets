import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { FixedClock } from "../../src/domain/clock.js";
import { registerGuest, uniqueEmail } from "../support/factories.js";
import { resetDatabase, startHarness } from "../support/harness.js";

const clock = new FixedClock("2027-01-01T10:00:00Z");
const harness = startHarness({ clock }, { LOGIN_ATTEMPTS: "3", LOGIN_WINDOW_SECONDS: "600", JWT_EXPIRES_IN: "2h" });
const app = harness.app;
afterAll(() => harness.close());
beforeEach(async () => {
  clock.set("2027-01-01T10:00:00Z");
  await resetDatabase(harness.pool);
});

describe("POST /api/auth/register", () => {
  it("creates a guest account and signs them in", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({ full_name: "  Mira Kapoor ", email: "  Mira@Example.COM ", password: "opening-night" });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      token_type: "bearer",
      expires_in: 7200,
      user: { full_name: "Mira Kapoor", email: "mira@example.com", is_admin: false },
    });
    expect(response.body.access_token).toEqual(expect.any(String));
    expect(response.body.user.id).toEqual(expect.any(Number));
    expect(JSON.stringify(response.body)).not.toContain("opening-night");
  });

  it("stores a bcrypt hash, never the password", async () => {
    await request(app)
      .post("/api/auth/register")
      .send({ full_name: "Mira", email: "mira@example.com", password: "opening-night" });
    const { rows } = await harness.pool.query("SELECT password_hash, role FROM users");
    expect(rows[0].password_hash).toMatch(/^\$2[aby]\$/);
    expect(rows[0].role).toBe("customer");
  });

  it("never lets someone register themselves as an admin", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({ full_name: "Sneaky", email: "sneaky@example.com", password: "opening-night", role: "admin", is_admin: true });
    expect(response.status).toBe(201);
    expect(response.body.user.is_admin).toBe(false);
  });

  it("refuses an email that is already registered, ignoring case", async () => {
    await request(app).post("/api/auth/register").send({ full_name: "A", email: "dup@example.com", password: "opening-night" });
    const response = await request(app)
      .post("/api/auth/register")
      .send({ full_name: "B", email: "DUP@example.com", password: "opening-night" });
    expect(response.status).toBe(409);
    expect(response.body.type).toBe("urn:nocturne:problem:email-taken");
  });

  it("lets only one of two simultaneous sign-ups for the same email through", async () => {
    const body = { full_name: "Racer", email: "race@example.com", password: "opening-night" };
    const results = await Promise.all([1, 2, 3].map(() => request(app).post("/api/auth/register").send(body)));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });

  it("explains every invalid field", async () => {
    const response = await request(app).post("/api/auth/register").send({ full_name: "", email: "not-an-email", password: "short" });
    expect(response.status).toBe(422);
    expect(response.body.type).toBe("urn:nocturne:problem:invalid-request");
    const fields = response.body.errors.map((e: { field: string }) => e.field).sort();
    expect(fields).toEqual(["email", "full_name", "password"]);
  });
});

describe("POST /api/auth/login", () => {
  it("signs in with the right password", async () => {
    const guest = await registerGuest(app, "Mira", "opening-night");
    const response = await request(app).post("/api/auth/login").send({ email: guest.user.email.toUpperCase(), password: "opening-night" });
    expect(response.status).toBe(200);
    expect(response.body.user.id).toBe(guest.user.id);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const guest = await registerGuest(app);
    const wrong = await request(app).post("/api/auth/login").send({ email: guest.user.email, password: "nope-nope-nope" });
    const unknown = await request(app).post("/api/auth/login").send({ email: uniqueEmail(), password: "nope-nope-nope" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.detail).toBe(unknown.body.detail);
  });

  it("slows down guessing: too many wrong passwords answer 429 until the window passes", async () => {
    const guest = await registerGuest(app);
    for (let i = 0; i < 3; i++) {
      await request(app).post("/api/auth/login").send({ email: guest.user.email, password: "guess-guess" });
    }
    const locked = await request(app).post("/api/auth/login").send({ email: guest.user.email, password: "opening-night" });
    expect(locked.status).toBe(429);
    expect(locked.body.type).toBe("urn:nocturne:problem:too-many-attempts");
    expect(Number(locked.headers["retry-after"])).toBeGreaterThan(0);

    clock.advance(601 * 1000);
    const later = await request(app).post("/api/auth/login").send({ email: guest.user.email, password: "opening-night" });
    expect(later.status).toBe(200);
  });

  it("forgets earlier failures after a successful sign-in", async () => {
    const guest = await registerGuest(app);
    for (let i = 0; i < 2; i++) {
      await request(app).post("/api/auth/login").send({ email: guest.user.email, password: "guess-guess" });
    }
    await request(app).post("/api/auth/login").send({ email: guest.user.email, password: "opening-night" });
    for (let i = 0; i < 2; i++) {
      await request(app).post("/api/auth/login").send({ email: guest.user.email, password: "guess-guess" });
    }
    const response = await request(app).post("/api/auth/login").send({ email: guest.user.email, password: "opening-night" });
    expect(response.status).toBe(200);
  });

  it("validates the payload", async () => {
    const response = await request(app).post("/api/auth/login").send({ email: "x" });
    expect(response.status).toBe(422);
  });
});

describe("GET /api/auth/me and bearer tokens", () => {
  it("returns the signed-in account", async () => {
    const guest = await registerGuest(app, "Mira Kapoor");
    const response = await request(app).get("/api/auth/me").set(guest.auth);
    expect(response.status).toBe(200);
    expect(response.body).toEqual(guest.user);
  });

  it("needs a bearer token", async () => {
    const response = await request(app).get("/api/auth/me");
    expect(response.status).toBe(401);
    expect(response.headers["www-authenticate"]).toBe("Bearer");
  });

  it("refuses a garbage token", async () => {
    const response = await request(app).get("/api/auth/me").set("Authorization", "Bearer not.a.token");
    expect(response.status).toBe(401);
    expect(response.body.detail).toMatch(/not valid/);
  });

  it("refuses an expired token", async () => {
    const guest = await registerGuest(app);
    clock.advance(2 * 3600 * 1000 + 1000);
    const response = await request(app).get("/api/auth/me").set(guest.auth);
    expect(response.status).toBe(401);
    expect(response.body.detail).toMatch(/expired/);
  });

  it("re-reads the account on every request, so a deleted account loses access at once", async () => {
    const guest = await registerGuest(app);
    await harness.pool.query("DELETE FROM users WHERE id = $1", [guest.user.id]);
    const response = await request(app).get("/api/auth/me").set(guest.auth);
    expect(response.status).toBe(401);
    expect(response.body.detail).toMatch(/no longer exists/);
  });
});
