import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { FixedClock } from "../../src/domain/clock.js";
import { bookAndPay, createEvent, registerGuest, signInAdmin, type Session } from "../support/factories.js";
import { resetDatabase, startHarness } from "../support/harness.js";

const clock = new FixedClock("2027-01-01T10:00:00Z");
const harness = startHarness({ clock }, { JWT_EXPIRES_IN: "365d" });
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

const seatsLeft = async (id: number) =>
  (await request(app).get(`/api/events/${id}`).set(guest.auth)).body.seats_available as number;

describe("POST /api/events/:id/book", () => {
  it("holds the seats for a priced event while the guest pays, and stores the booking record", async () => {
    const event = await createEvent(app, admin, { price: 1250.5, seats_available: 10, starts_at: "2027-02-01T14:00:00Z" });
    const response = await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 3 });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      tickets: 3,
      unit_price: 1250.5,
      total_price: 3751.5,
      status: "pending",
      booked_at: "2027-01-01T10:00:00.000Z",
      hold_expires_at: "2027-01-01T10:05:00.000Z", // holds last 5 minutes by default
      cancelled_at: null,
      cancellable: true,
      event: { id: event.id, code: event.code, starts_at: "2027-02-01T14:00:00.000Z", withdrawn: false },
    });
    expect(response.body.reference).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(await seatsLeft(event.id)).toBe(7);

    const { rows } = await harness.pool.query("SELECT user_id, event_id, tickets, total_price_paise, status FROM bookings");
    expect(rows).toEqual([{ user_id: guest.user.id, event_id: event.id, tickets: 3, total_price_paise: 375150, status: "pending" }]);
  });

  it("confirms a free event straight away, with nothing to pay", async () => {
    const event = await createEvent(app, admin, { price: 0, seats_available: 10 });
    const response = await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 2 });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ status: "confirmed", total_price: 0, hold_expires_at: null, payment: null });
  });

  it("keeps the price paid even if the event's price changes later", async () => {
    const event = await createEvent(app, admin, { code: "PRICE", price: 500 });
    await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 2 });
    await request(app)
      .put(`/api/events/${event.id}`)
      .set(admin.auth)
      .send({ code: "PRICE", name: "N", venue: "V", category: "concert", starts_at: event.starts_at, price: 900, seats_available: 1 });
    const mine = await request(app).get("/api/bookings/me").set(guest.auth);
    expect(mine.body[0]).toMatchObject({ unit_price: 500, total_price: 1000 });
  });

  it.each([0, -1, 2.5, "2", true, null])("refuses %j tickets with 422 and leaves the seats alone", async (tickets) => {
    const event = await createEvent(app, admin, { seats_available: 10 });
    const response = await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets });
    expect(response.status).toBe(422);
    expect(response.body.errors[0]).toEqual({ field: "tickets", message: "tickets must be a whole number of at least 1" });
    expect(await seatsLeft(event.id)).toBe(10);
  });

  it("refuses more tickets than seats left, saying how many are left", async () => {
    const event = await createEvent(app, admin, { seats_available: 3 });
    const response = await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 5 });
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({
      type: "urn:nocturne:problem:not-enough-seats",
      detail: `Only 3 seats are left for ${event.code}.`,
      seats_available: 3,
      requested: 5,
    });
    expect(await seatsLeft(event.id)).toBe(3);
  });

  it("says sold out when nothing is left", async () => {
    const event = await createEvent(app, admin, { seats_available: 0 });
    const response = await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 1 });
    expect(response.status).toBe(409);
    expect(response.body.type).toBe("urn:nocturne:problem:sold-out");
  });

  it("refuses an event that has started, from its first minute", async () => {
    const event = await createEvent(app, admin, { starts_at: "2027-01-05T18:00:00Z" });
    clock.set("2027-01-05T18:00:00Z");
    const response = await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 1 });
    expect(response.status).toBe(409);
    expect(response.body.type).toBe("urn:nocturne:problem:event-started");
  });

  it("answers 404 for unknown and withdrawn events", async () => {
    const event = await createEvent(app, admin);
    await request(app).delete(`/api/events/${event.id}`).set(admin.auth);
    expect((await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 1 })).status).toBe(404);
    expect((await request(app).post("/api/events/999/book").set(guest.auth).send({ tickets: 1 })).status).toBe(404);
  });

  it("needs a bearer token", async () => {
    const event = await createEvent(app, admin);
    expect((await request(app).post(`/api/events/${event.id}/book`).send({ tickets: 1 })).status).toBe(401);
  });
});

describe("POST /api/events/:id/add-seats", () => {
  it("adds seats and grows the capacity", async () => {
    const event = await createEvent(app, admin, { seats_available: 0 });
    const response = await request(app).post(`/api/events/${event.id}/add-seats`).set(admin.auth).send({ seats: 50 });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ seats_available: 50, capacity: 50 });
  });

  it("is for admins only", async () => {
    const event = await createEvent(app, admin);
    expect((await request(app).post(`/api/events/${event.id}/add-seats`).set(guest.auth).send({ seats: 5 })).status).toBe(403);
  });

  it("validates the seat count", async () => {
    const event = await createEvent(app, admin);
    const response = await request(app).post(`/api/events/${event.id}/add-seats`).set(admin.auth).send({ seats: 0 });
    expect(response.status).toBe(422);
    expect(response.body.errors[0].field).toBe("seats");
  });

  it("refuses once the event has started, and for unknown events", async () => {
    const event = await createEvent(app, admin, { starts_at: "2027-01-02T10:00:00Z" });
    clock.set("2027-01-03T10:00:00Z");
    expect((await request(app).post(`/api/events/${event.id}/add-seats`).set(admin.auth).send({ seats: 5 })).status).toBe(409);
    expect((await request(app).post("/api/events/999/add-seats").set(admin.auth).send({ seats: 5 })).status).toBe(404);
  });

  it("never loses an addition when admins add seats at the same time", async () => {
    const event = await createEvent(app, admin, { seats_available: 0 });
    await Promise.all(
      Array.from({ length: 20 }, () => request(app).post(`/api/events/${event.id}/add-seats`).set(admin.auth).send({ seats: 5 })),
    );
    const after = (await request(app).get(`/api/events/${event.id}`).set(admin.auth)).body;
    expect(after).toMatchObject({ seats_available: 100, capacity: 100 });
  });
});

describe("GET /api/bookings/me and GET /api/bookings/:id", () => {
  it("lists only my bookings, newest first", async () => {
    const event = await createEvent(app, admin);
    const other = await registerGuest(app, "Someone Else");
    await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 1 });
    clock.advance(60_000);
    await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 2 });
    await request(app).post(`/api/events/${event.id}/book`).set(other.auth).send({ tickets: 4 });

    const response = await request(app).get("/api/bookings/me").set(guest.auth);
    expect(response.status).toBe(200);
    expect(response.body.map((b: { tickets: number }) => b.tickets)).toEqual([2, 1]);
  });

  it("shows one booking to the person who made it and to admins, and 404 to anyone else", async () => {
    const event = await createEvent(app, admin);
    const booking = (await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 1 })).body;
    const stranger = await registerGuest(app, "Stranger");
    expect((await request(app).get(`/api/bookings/${booking.id}`).set(guest.auth)).status).toBe(200);
    expect((await request(app).get(`/api/bookings/${booking.id}`).set(admin.auth)).status).toBe(200);
    expect((await request(app).get(`/api/bookings/${booking.id}`).set(stranger.auth)).status).toBe(404);
    expect((await request(app).get("/api/bookings/9999").set(guest.auth)).status).toBe(404);
  });
});

describe("GET /api/bookings (the box office overview)", () => {
  it("pages through every booking with the guest who made it", async () => {
    const event = await createEvent(app, admin);
    for (let i = 1; i <= 3; i++) {
      clock.advance(1000);
      await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: i });
    }
    const response = await request(app).get("/api/bookings?limit=2&offset=0").set(admin.auth);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ total: 3, limit: 2, offset: 0 });
    expect(response.body.items.map((b: { tickets: number }) => b.tickets)).toEqual([3, 2]);
    expect(response.body.items[0].guest).toEqual({ id: guest.user.id, full_name: guest.user.full_name, email: guest.user.email });
    expect(JSON.stringify(response.body)).not.toContain("password");
  });

  it("filters by event, status and a search over reference, name and email", async () => {
    const first = await createEvent(app, admin, { code: "FIRST" });
    const second = await createEvent(app, admin, { code: "SECOND" });
    const other = await registerGuest(app, "Zubin Mehta");
    const kept = (await request(app).post(`/api/events/${first.id}/book`).set(guest.auth).send({ tickets: 1 })).body;
    const dropped = (await request(app).post(`/api/events/${second.id}/book`).set(other.auth).send({ tickets: 1 })).body;
    await request(app).post(`/api/bookings/${dropped.id}/cancel`).set(other.auth);

    const ids = async (query: string) =>
      (await request(app).get(`/api/bookings?${query}`).set(admin.auth)).body.items.map((b: { id: number }) => b.id);
    expect(await ids(`event_id=${first.id}`)).toEqual([kept.id]);
    expect(await ids("status=cancelled")).toEqual([dropped.id]);
    expect(await ids("q=zubin")).toEqual([dropped.id]);
    expect(await ids(`q=${kept.reference.toLowerCase()}`)).toEqual([kept.id]);
  });

  it("is for admins only and validates paging", async () => {
    expect((await request(app).get("/api/bookings").set(guest.auth)).status).toBe(403);
    expect((await request(app).get("/api/bookings?limit=500").set(admin.auth)).status).toBe(422);
    expect((await request(app).get("/api/bookings?status=lost").set(admin.auth)).status).toBe(422);
  });
});

describe("POST /api/bookings/:id/cancel", () => {
  it("cancels, returns the seats and records when", async () => {
    const event = await createEvent(app, admin, { seats_available: 10 });
    const booking = (await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 4 })).body;
    clock.advance(60_000);
    const response = await request(app).post(`/api/bookings/${booking.id}/cancel`).set(guest.auth);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: "cancelled", cancelled_at: "2027-01-01T10:01:00.000Z", cancellable: false });
    expect(await seatsLeft(event.id)).toBe(10);
  });

  it("only lets the person who made the booking cancel it, admins included", async () => {
    const event = await createEvent(app, admin);
    const booking = (await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 1 })).body;
    const stranger = await registerGuest(app, "Stranger");
    expect((await request(app).post(`/api/bookings/${booking.id}/cancel`).set(stranger.auth)).status).toBe(403);
    expect((await request(app).post(`/api/bookings/${booking.id}/cancel`).set(admin.auth)).status).toBe(403);
  });

  it("cannot cancel twice", async () => {
    const event = await createEvent(app, admin, { seats_available: 10 });
    const booking = (await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 2 })).body;
    await request(app).post(`/api/bookings/${booking.id}/cancel`).set(guest.auth);
    const again = await request(app).post(`/api/bookings/${booking.id}/cancel`).set(guest.auth);
    expect(again.status).toBe(409);
    expect(again.body.type).toBe("urn:nocturne:problem:already-cancelled");
    expect(await seatsLeft(event.id)).toBe(10);
  });

  it("cannot cancel once the event has started", async () => {
    const event = await createEvent(app, admin, { starts_at: "2027-01-02T10:00:00Z" });
    const booking = await bookAndPay(app, guest, event.id, 1);
    clock.set("2027-01-02T10:00:00Z");
    const response = await request(app).post(`/api/bookings/${booking.id}/cancel`).set(guest.auth);
    expect(response.status).toBe(409);
    expect(response.body.type).toBe("urn:nocturne:problem:event-started");
    const mine = (await request(app).get("/api/bookings/me").set(guest.auth)).body;
    expect(mine[0]).toMatchObject({ status: "confirmed", cancellable: false });
  });

  it("answers 404 for an unknown booking", async () => {
    expect((await request(app).post("/api/bookings/9999/cancel").set(guest.auth)).status).toBe(404);
  });
});

describe("withdrawing an event", () => {
  it("cancels its bookings, and guests still see what happened", async () => {
    const event = await createEvent(app, admin);
    await bookAndPay(app, guest, event.id, 2);
    await request(app).delete(`/api/events/${event.id}`).set(admin.auth);
    const mine = (await request(app).get("/api/bookings/me").set(guest.auth)).body;
    expect(mine[0]).toMatchObject({ status: "cancelled", cancellable: false, event: { withdrawn: true } });
  });
});

describe("under concurrency", () => {
  it("100 buyers racing for the last 10 seats: exactly 10 succeed and nothing is oversold", async () => {
    const event = await createEvent(app, admin, { seats_available: 10 });
    const buyers = await Promise.all(Array.from({ length: 100 }, (_, i) => registerGuest(app, `Buyer ${i}`)));

    const results = await Promise.all(
      buyers.map((buyer) => request(app).post(`/api/events/${event.id}/book`).set(buyer.auth).send({ tickets: 1 })),
    );

    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(10);
    expect(statuses.filter((s) => s === 409)).toHaveLength(90);
    expect(await seatsLeft(event.id)).toBe(0);
    const { rows } = await harness.pool.query("SELECT COALESCE(SUM(tickets), 0) AS sold FROM bookings WHERE status IN ('pending', 'confirmed')");
    expect(rows[0].sold).toBe(10);
  }, 60_000);

  it("five simultaneous cancellations of one booking return its seats exactly once", async () => {
    const event = await createEvent(app, admin, { seats_available: 10 });
    const booking = (await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 3 })).body;
    const results = await Promise.all(
      Array.from({ length: 5 }, () => request(app).post(`/api/bookings/${booking.id}/cancel`).set(guest.auth)),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409, 409, 409]);
    expect(await seatsLeft(event.id)).toBe(10);
  });
});
