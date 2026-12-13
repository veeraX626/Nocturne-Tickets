import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { FixedClock } from "../../src/domain/clock.js";
import { createEvent, registerGuest, signInAdmin, type Session } from "../support/factories.js";
import { resetDatabase, startHarness } from "../support/harness.js";

const clock = new FixedClock("2027-01-01T10:00:00Z");
const harness = startHarness({ clock }, { JWT_EXPIRES_IN: "30d" });
const app = harness.app;
afterAll(() => harness.close());

let admin: Session;
let guest: Session;
beforeEach(async () => {
  clock.set("2027-01-01T10:00:00Z");
  await resetDatabase(harness.pool);
  admin = await signInAdmin(app, harness.pool);
  guest = await registerGuest(app);
});

const draft = {
  code: "raga-01",
  name: "Ragas After Midnight",
  venue: "Tata Theatre, NCPA, Mumbai",
  category: "concert",
  description: "A late-night Hindustani classical set.",
  starts_at: "2027-01-15T19:30:00+05:30",
  price: 1250.5,
  seats_available: 120,
};

describe("POST /api/events", () => {
  it("lets an admin schedule an event", async () => {
    const response = await request(app).post("/api/events").set(admin.auth).send(draft);
    expect(response.status).toBe(201);
    expect(response.headers.location).toBe(`/api/events/${response.body.id}`);
    expect(response.body).toEqual({
      id: expect.any(Number),
      code: "RAGA-01",
      name: "Ragas After Midnight",
      venue: "Tata Theatre, NCPA, Mumbai",
      category: "concert",
      description: "A late-night Hindustani classical set.",
      starts_at: "2027-01-15T14:00:00.000Z",
      price: 1250.5,
      seats_available: 120,
      capacity: 120,
    });
  });

  it("is for admins only", async () => {
    const response = await request(app).post("/api/events").set(guest.auth).send(draft);
    expect(response.status).toBe(403);
    expect(response.body.type).toBe("urn:nocturne:problem:forbidden");
  });

  it("needs a signed-in caller", async () => {
    expect((await request(app).post("/api/events").send(draft)).status).toBe(401);
  });

  it("refuses an event code that is already in use, ignoring case", async () => {
    await request(app).post("/api/events").set(admin.auth).send(draft);
    const response = await request(app).post("/api/events").set(admin.auth).send({ ...draft, code: "RAGA-01" });
    expect(response.status).toBe(409);
    expect(response.body.type).toBe("urn:nocturne:problem:event-code-taken");
    expect(response.body.detail).toBe('Event code "RAGA-01" is already in use.');
  });

  it("refuses an event that would start in the past", async () => {
    const response = await request(app)
      .post("/api/events")
      .set(admin.auth)
      .send({ ...draft, starts_at: "2026-12-31T10:00:00Z" });
    expect(response.status).toBe(422);
    expect(response.body.type).toBe("urn:nocturne:problem:starts-in-the-past");
  });

  it("explains every invalid field", async () => {
    const response = await request(app).post("/api/events").set(admin.auth).send({
      code: "x",
      name: "",
      venue: "V",
      category: "opera",
      starts_at: "2027-01-15T19:30:00",
      price: -1,
      seats_available: 2.5,
    });
    expect(response.status).toBe(422);
    const fields = response.body.errors.map((e: { field: string }) => e.field).sort();
    expect(fields).toEqual(["category", "code", "name", "price", "seats_available", "starts_at"]);
  });

  it("refuses prices with fractions of a paisa and prices sent as text", async () => {
    for (const price of [10.555, "100"]) {
      const response = await request(app).post("/api/events").set(admin.auth).send({ ...draft, price });
      expect(response.status).toBe(422);
    }
  });
});

describe("GET /api/events", () => {
  it("lists upcoming events, soonest first", async () => {
    await createEvent(app, admin, { code: "LATER", starts_at: "2027-03-01T10:00:00Z" });
    await createEvent(app, admin, { code: "SOONER", starts_at: "2027-01-02T10:00:00Z" });
    const response = await request(app).get("/api/events").set(guest.auth);
    expect(response.status).toBe(200);
    expect(response.body.map((e: { code: string }) => e.code)).toEqual(["SOONER", "LATER"]);
  });

  it("leaves out events that have started, unless an admin asks for them", async () => {
    await createEvent(app, admin, { code: "EARLY", starts_at: "2027-01-02T10:00:00Z" });
    await createEvent(app, admin, { code: "LATE", starts_at: "2027-03-01T10:00:00Z" });
    clock.set("2027-01-02T10:00:00Z"); // EARLY starts this very minute

    const guestView = await request(app).get("/api/events?include_past=true").set(guest.auth);
    expect(guestView.body.map((e: { code: string }) => e.code)).toEqual(["LATE"]);

    const adminView = await request(app).get("/api/events?include_past=true").set(admin.auth);
    expect(adminView.body.map((e: { code: string }) => e.code)).toEqual(["EARLY", "LATE"]);
  });

  it("is public: guests browse without signing in", async () => {
    await createEvent(app, admin, { code: "PUBLIC" });
    const response = await request(app).get("/api/events");
    expect(response.status).toBe(200);
    expect(response.body.map((e: { code: string }) => e.code)).toContain("PUBLIC");
  });
});

describe("GET /api/events/:id", () => {
  it("shows one event", async () => {
    const event = await createEvent(app, admin);
    const response = await request(app).get(`/api/events/${event.id}`).set(guest.auth);
    expect(response.status).toBe(200);
    expect(response.body.code).toBe(event.code);
  });

  it("answers 404 for an unknown or malformed id", async () => {
    expect((await request(app).get("/api/events/9999").set(guest.auth)).status).toBe(404);
    expect((await request(app).get("/api/events/abc").set(guest.auth)).status).toBe(404);
  });
});

describe("PUT /api/events/:id", () => {
  it("replaces the descriptive fields but never the seat count", async () => {
    const event = await createEvent(app, admin, { seats_available: 50 });
    const response = await request(app)
      .put(`/api/events/${event.id}`)
      .set(admin.auth)
      .send({ ...draft, code: event.code, name: "Ragas Before Dawn", price: 900, seats_available: 5 });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ name: "Ragas Before Dawn", price: 900, seats_available: 50, capacity: 50 });
  });

  it("refuses a code another event already uses, but keeps its own", async () => {
    const first = await createEvent(app, admin, { code: "FIRST" });
    await createEvent(app, admin, { code: "SECOND" });
    const clash = await request(app).put(`/api/events/${first.id}`).set(admin.auth).send({ ...draft, code: "second" });
    expect(clash.status).toBe(409);
    const same = await request(app).put(`/api/events/${first.id}`).set(admin.auth).send({ ...draft, code: "FIRST" });
    expect(same.status).toBe(200);
  });

  it("refuses moving an event into the past", async () => {
    const event = await createEvent(app, admin);
    const response = await request(app)
      .put(`/api/events/${event.id}`)
      .set(admin.auth)
      .send({ ...draft, code: event.code, starts_at: "2026-06-01T10:00:00Z" });
    expect(response.status).toBe(422);
  });

  it("still lets an admin correct the details of an event that has started", async () => {
    const event = await createEvent(app, admin, { starts_at: "2027-01-02T10:00:00Z" });
    clock.set("2027-01-03T10:00:00Z");
    const response = await request(app)
      .put(`/api/events/${event.id}`)
      .set(admin.auth)
      .send({ ...draft, code: event.code, starts_at: "2027-01-02T10:00:00Z", name: "Corrected" });
    expect(response.status).toBe(200);
  });

  it("is for admins only and answers 404 for unknown events", async () => {
    const event = await createEvent(app, admin);
    expect((await request(app).put(`/api/events/${event.id}`).set(guest.auth).send(draft)).status).toBe(403);
    expect((await request(app).put("/api/events/9999").set(admin.auth).send(draft)).status).toBe(404);
  });
});

describe("DELETE /api/events/:id", () => {
  it("withdraws the event from the programme", async () => {
    const event = await createEvent(app, admin);
    const response = await request(app).delete(`/api/events/${event.id}`).set(admin.auth);
    expect(response.status).toBe(204);
    expect((await request(app).get(`/api/events/${event.id}`).set(guest.auth)).status).toBe(404);
    expect((await request(app).get("/api/events").set(guest.auth)).body).toEqual([]);
  });

  it("frees the code for a new event", async () => {
    const event = await createEvent(app, admin, { code: "REUSE" });
    await request(app).delete(`/api/events/${event.id}`).set(admin.auth);
    const again = await request(app).post("/api/events").set(admin.auth).send({ ...draft, code: "reuse" });
    expect(again.status).toBe(201);
  });

  it("is for admins only and answers 404 the second time", async () => {
    const event = await createEvent(app, admin);
    expect((await request(app).delete(`/api/events/${event.id}`).set(guest.auth)).status).toBe(403);
    expect((await request(app).delete(`/api/events/${event.id}`).set(admin.auth)).status).toBe(204);
    expect((await request(app).delete(`/api/events/${event.id}`).set(admin.auth)).status).toBe(404);
  });
});
