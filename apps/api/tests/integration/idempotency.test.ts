import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { FixedClock } from "../../src/domain/clock.js";
import { createEvent, registerGuest, signInAdmin, TEST_CARD, type Session } from "../support/factories.js";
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

const book = (eventId: number, tickets: number, key?: string, who = guest) => {
  const call = request(app).post(`/api/events/${eventId}/book`).set(who.auth);
  return (key ? call.set("Idempotency-Key", key) : call).send({ tickets });
};
const seatsLeft = async (id: number) => (await request(app).get(`/api/events/${id}`).set(admin.auth)).body.seats_available as number;

describe("Idempotency-Key", () => {
  it("replays the first answer when a booking is retried with the same key", async () => {
    const event = await createEvent(app, admin, { price: 500, seats_available: 10 });
    const first = await book(event.id, 2, "checkout-1");
    const retry = await book(event.id, 2, "checkout-1");
    expect(first.status).toBe(201);
    expect(retry.status).toBe(201);
    expect(retry.headers["idempotent-replayed"]).toBe("true");
    expect(retry.body.id).toBe(first.body.id);
    expect(await seatsLeft(event.id)).toBe(8);
  });

  it("books again without a key, or with a new key", async () => {
    const event = await createEvent(app, admin, { price: 500, seats_available: 10 });
    await book(event.id, 1);
    await book(event.id, 1);
    await book(event.id, 1, "a");
    await book(event.id, 1, "b");
    expect(await seatsLeft(event.id)).toBe(6);
  });

  it("refuses a key reused for a different request", async () => {
    const event = await createEvent(app, admin, { price: 500, seats_available: 10 });
    await book(event.id, 2, "checkout-2");
    const other = await book(event.id, 3, "checkout-2");
    expect(other.status).toBe(422);
    expect(other.body.type).toBe("urn:nocturne:problem:idempotency-key-reused");
  });

  it("keeps keys per account", async () => {
    const event = await createEvent(app, admin, { price: 500, seats_available: 10 });
    const someoneElse = await registerGuest(app, "Someone Else");
    await book(event.id, 1, "same-key");
    const theirs = await book(event.id, 1, "same-key", someoneElse);
    expect(theirs.headers["idempotent-replayed"]).toBeUndefined();
    expect(await seatsLeft(event.id)).toBe(8);
  });

  it("replays refusals too, so a retry never sneaks past a rule", async () => {
    const event = await createEvent(app, admin, { price: 500, seats_available: 1 });
    const first = await book(event.id, 2, "too-many");
    await request(app).post(`/api/events/${event.id}/add-seats`).set(admin.auth).send({ seats: 5 });
    const retry = await book(event.id, 2, "too-many");
    expect(first.status).toBe(409);
    expect(retry.status).toBe(409);
    expect(retry.headers["idempotent-replayed"]).toBe("true");
  });

  it("lets only one of several simultaneous requests with one key through", async () => {
    const event = await createEvent(app, admin, { price: 500, seats_available: 10 });
    const results = await Promise.all(Array.from({ length: 6 }, () => book(event.id, 1, "burst")));
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 201).length).toBeGreaterThanOrEqual(1);
    expect(statuses.every((s) => s === 201 || s === 409)).toBe(true);
    expect(new Set(results.filter((r) => r.status === 201).map((r) => r.body.id)).size).toBe(1);
    expect(await seatsLeft(event.id)).toBe(9);
  });

  it("works for paying too", async () => {
    const event = await createEvent(app, admin, { price: 500, seats_available: 10 });
    const booking = (await book(event.id, 1)).body;
    const pay = () =>
      request(app).post(`/api/payments/${booking.payment.id}/confirm`).set(guest.auth).set("Idempotency-Key", "pay-1").send({ card: TEST_CARD });
    const first = await pay();
    const again = await pay();
    expect(first.status).toBe(200);
    expect(again.status).toBe(200);
    expect(again.headers["idempotent-replayed"]).toBe("true");
  });

  it("forgets keys after a day", async () => {
    const event = await createEvent(app, admin, { price: 500, seats_available: 10 });
    await book(event.id, 1, "old-key");
    clock.advance(25 * 3600_000);
    await createEvent(app, admin, { code: "LATER", price: 500, starts_at: "2027-03-01T10:00:00Z" });
    const fresh = await book(event.id, 1, "old-key");
    expect(fresh.headers["idempotent-replayed"]).toBeUndefined();
    // The day-old hold lapsed long ago, so booking released its seat first: 10 - 1.
    expect(await seatsLeft(event.id)).toBe(9);
  });

  it("validates the key", async () => {
    const event = await createEvent(app, admin, { price: 500 });
    expect((await book(event.id, 1, "x".repeat(300))).status).toBe(422);
  });
});
