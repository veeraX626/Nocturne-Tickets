/**
 * The pre-deploy gate: a public catalogue, holds that lapse on their own,
 * Razorpay payments that are only believed when signed, one ticket per seat
 * with a signed QR that admits once, and notifications that stay private.
 */
import { randomBytes } from "node:crypto";

import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { FixedClock } from "../../src/domain/clock.js";
import { hmacHex, RazorpayGateway } from "../../src/payments/razorpay-gateway.js";
import { createEvent, registerGuest, signInAdmin, type Session } from "../support/factories.js";
import { resetDatabase, startHarness } from "../support/harness.js";

const KEY_SECRET = "rzp-test-key-secret";
const WEBHOOK_SECRET = "rzp-test-webhook-secret";

/** Razorpay's Orders API, faked: every POST /orders returns a fresh order id. */
const orders: { amount: number; currency: string }[] = [];
const fakeRazorpay = (async (url: string | URL | Request, init?: RequestInit) => {
  if (String(url).endsWith("/orders") && init?.method === "POST") {
    const body = JSON.parse(String(init.body)) as { amount: number; currency: string };
    orders.push(body);
    return new Response(JSON.stringify({ id: `order_${randomBytes(7).toString("hex")}`, ...body }), { status: 200 });
  }
  return new Response(JSON.stringify({ error: { description: "not faked" } }), { status: 400 });
}) as typeof fetch;

const clock = new FixedClock("2027-01-01T10:00:00Z");
const gateway = new RazorpayGateway({ keyId: "rzp_test_key", keySecret: KEY_SECRET, webhookSecret: WEBHOOK_SECRET }, fakeRazorpay);
const harness = startHarness({ clock, gateway }, { JWT_EXPIRES_IN: "365d", HOLD_MINUTES: "5" });
const app = harness.app;
const unconfigured = startHarness({ clock, gateway: new RazorpayGateway({ keyId: undefined, keySecret: undefined, webhookSecret: undefined }) });
afterAll(async () => {
  await harness.close();
  await unconfigured.close();
});

let admin: Session;
let guest: Session;
beforeEach(async () => {
  clock.set("2027-01-01T10:00:00Z");
  orders.length = 0;
  await resetDatabase(harness.pool);
  admin = await signInAdmin(app, harness.pool);
  guest = await registerGuest(app);
});

const seatsLeft = async (eventId: number) => (await request(app).get(`/api/events/${eventId}`)).body.seats_available as number;
const book = (who: Session, eventId: number, tickets: number) => request(app).post(`/api/events/${eventId}/book`).set(who.auth).send({ tickets });
const openOrder = (who: Session, bookingId: number) => request(app).post("/api/payments/orders").set(who.auth).send({ booking_id: bookingId });
const signed = (orderId: string, paymentId = `pay_${randomBytes(7).toString("hex")}`) => ({
  razorpay_order_id: orderId,
  razorpay_payment_id: paymentId,
  razorpay_signature: hmacHex(KEY_SECRET, `${orderId}|${paymentId}`),
});
const verify = (who: Session, body: object) => request(app).post("/api/payments/verify").set(who.auth).send(body);
const webhook = (body: object, secret = WEBHOOK_SECRET) => {
  const raw = JSON.stringify(body);
  return request(app)
    .post("/api/webhooks/razorpay")
    .set("Content-Type", "application/json")
    .set("X-Razorpay-Signature", hmacHex(secret, raw))
    .send(raw);
};
const paymentEvent = (event: "payment.captured" | "payment.failed", orderId: string, paymentId: string) => ({
  event,
  payload: {
    payment: {
      entity: {
        id: paymentId,
        order_id: orderId,
        status: event === "payment.captured" ? "captured" : "failed",
        error_code: event === "payment.failed" ? "BAD_REQUEST_ERROR" : null,
        error_description: event === "payment.failed" ? "Payment was declined by the bank." : null,
      },
    },
  },
});
const count = async (sql: string, params: unknown[] = []) => (await harness.pool.query<{ n: number }>(sql, params)).rows[0]!.n;

/** Book `tickets` seats, open the order and pay it with a valid signature. */
async function bookAndPay(who: Session, eventId: number, tickets: number) {
  const held = await book(who, eventId, tickets);
  const order = await openOrder(who, held.body.id);
  const paid = await verify(who, signed(order.body.order_id));
  expect(paid.status).toBe(200);
  const mine = await request(app).get("/api/bookings/me").set(who.auth);
  return mine.body.find((b: { id: number }) => b.id === held.body.id);
}

describe("public event discovery", () => {
  it("lets signed-out visitors list, search and open events, but not book them", async () => {
    const event = await createEvent(app, admin, { code: "OPENDOOR", price: 500 });
    expect((await request(app).get("/api/events")).status).toBe(200);
    expect((await request(app).get("/api/events/search?q=open")).status).toBe(200);
    const one = await request(app).get(`/api/events/${event.id}`);
    expect(one.status).toBe(200);
    expect(one.body).not.toHaveProperty("bookings");
    expect(JSON.stringify(one.body)).not.toMatch(/@/); // no customer emails

    expect((await request(app).post(`/api/events/${event.id}/book`).send({ tickets: 1 })).status).toBe(401);
  });

  it("keeps bookings, payments, notifications and admin routes behind sign-in and roles", async () => {
    expect((await request(app).get("/api/bookings/me")).status).toBe(401);
    expect((await request(app).get("/api/notifications")).status).toBe(401);
    expect((await request(app).post("/api/payments/orders").send({ booking_id: 1 })).status).toBe(401);
    expect((await request(app).post("/api/admin/tickets/check-in").send({ code: "x" })).status).toBe(401);
    expect((await request(app).post("/api/admin/tickets/check-in").set(guest.auth).send({ code: "x" })).status).toBe(403);
    expect((await request(app).post("/api/events").send({})).status).toBe(401);
    expect((await request(app).post("/api/events").set(guest.auth).send({})).status).toBe(403);
  });

  it("answers /healthz for the load balancer", async () => {
    expect((await request(app).get("/healthz")).body).toEqual({ status: "ok", database: "reachable" });
  });
});

describe("holds: concurrency, expiry and cancellation", () => {
  it("never oversells: of 12 simultaneous buyers for 5 seats, exactly 5 get one", async () => {
    const event = await createEvent(app, admin, { price: 800, seats_available: 5 });
    const buyers = await Promise.all(Array.from({ length: 12 }, (_, i) => registerGuest(app, `Buyer ${i}`)));
    const results = await Promise.all(buyers.map((who) => book(who, event.id, 1)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(5);
    expect(results.filter((r) => r.status === 409)).toHaveLength(7);
    expect(await seatsLeft(event.id)).toBe(0);
  });

  it("releases a lapsed hold for the next buyer without waiting for the sweeper", async () => {
    const event = await createEvent(app, admin, { price: 800, seats_available: 2 });
    const first = await book(guest, event.id, 2);
    expect(first.body).toMatchObject({ status: "pending", hold_expires_at: "2027-01-01T10:05:00.000Z" });
    const other = await registerGuest(app, "Late Comer");
    expect((await book(other, event.id, 1)).status).toBe(409); // still held

    clock.advance(5 * 60_000);
    const second = await book(other, event.id, 2);
    expect(second.status).toBe(201);
    expect(await seatsLeft(event.id)).toBe(0);
    const { rows } = await harness.pool.query("SELECT status FROM bookings WHERE id = $1", [first.body.id]);
    expect(rows[0].status).toBe("expired");
  });

  it("returns seats once: a second cancel and cancelling an expired hold are refused", async () => {
    const event = await createEvent(app, admin, { price: 0, seats_available: 4 });
    const booking = (await book(guest, event.id, 3)).body;
    expect((await request(app).post(`/api/bookings/${booking.id}/cancel`).set(guest.auth)).status).toBe(200);
    expect((await request(app).post(`/api/bookings/${booking.id}/cancel`).set(guest.auth)).status).toBe(409);
    expect(await seatsLeft(event.id)).toBe(4);

    const priced = await createEvent(app, admin, { code: "PRICED", price: 100, seats_available: 2 });
    const hold = (await book(guest, priced.id, 2)).body;
    clock.advance(6 * 60_000);
    const late = await request(app).post(`/api/bookings/${hold.id}/cancel`).set(guest.auth);
    expect(late.status).toBe(409);
    expect(late.body.type).toBe("urn:nocturne:problem:hold-expired");
    await book(guest, priced.id, 1); // lazily expires the hold
    expect(await seatsLeft(priced.id)).toBe(1);
  });
});

describe("Razorpay payments", () => {
  it("prices the order from the database and refuses someone else's booking", async () => {
    const event = await createEvent(app, admin, { price: 1250.5, seats_available: 10 });
    const held = await book(guest, event.id, 2);
    expect(held.body.payment).toMatchObject({ gateway: "razorpay", status: "requires_payment", gateway_ref: null });

    const order = await openOrder(guest, held.body.id);
    expect(order.status).toBe(201);
    expect(order.body).toMatchObject({ key_id: "rzp_test_key", amount_paise: 250100, currency: "INR", order_id: expect.stringMatching(/^order_/) });
    expect(orders).toEqual([expect.objectContaining({ amount: 250100, currency: "INR" })]);
    expect((await openOrder(guest, held.body.id)).body.order_id).toBe(order.body.order_id); // same order again

    const stranger = await registerGuest(app, "Someone Else");
    expect((await openOrder(stranger, held.body.id)).status).toBe(404);
  });

  it("confirms nothing on an invalid signature", async () => {
    const event = await createEvent(app, admin, { price: 500, seats_available: 10 });
    const held = await book(guest, event.id, 2);
    const order = await openOrder(guest, held.body.id);
    const forged = { ...signed(order.body.order_id), razorpay_signature: "0".repeat(64) };

    const response = await verify(guest, forged);
    expect(response.status).toBe(400);
    expect(response.body.type).toBe("urn:nocturne:problem:invalid-signature");
    expect(await count("SELECT COUNT(*) AS n FROM tickets")).toBe(0);
    const { rows } = await harness.pool.query("SELECT b.status, p.status AS paid FROM bookings b JOIN payments p ON p.booking_id = b.id");
    expect(rows).toEqual([{ status: "pending", paid: "requires_payment" }]);
  });

  it("on a valid signature confirms the booking, issues one ticket per seat and one notification; replays change nothing", async () => {
    const event = await createEvent(app, admin, { price: 500, seats_available: 10 });
    const held = await book(guest, event.id, 3);
    const order = await openOrder(guest, held.body.id);
    const proof = signed(order.body.order_id);

    const first = await verify(guest, proof);
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ status: "confirmed", payment: { status: "succeeded" } });
    expect((await verify(guest, proof)).status).toBe(200);
    expect((await webhook(paymentEvent("payment.captured", proof.razorpay_order_id, proof.razorpay_payment_id))).status).toBe(200);
    expect((await webhook(paymentEvent("payment.captured", proof.razorpay_order_id, proof.razorpay_payment_id))).status).toBe(200);

    expect(await count("SELECT COUNT(*) AS n FROM tickets WHERE booking_id = $1", [held.body.id])).toBe(3);
    expect(await count("SELECT COUNT(*) AS n FROM notifications WHERE kind = 'booking_confirmed'")).toBe(1);
    expect(await seatsLeft(event.id)).toBe(7);
  });

  it("confirms from the webhook alone, once, if the browser never comes back", async () => {
    const event = await createEvent(app, admin, { price: 500, seats_available: 10 });
    const held = await book(guest, event.id, 2);
    const order = await openOrder(guest, held.body.id);
    const captured = paymentEvent("payment.captured", order.body.order_id, "pay_WEBHOOK123");
    await webhook(captured);
    await webhook(captured);
    expect(await count("SELECT COUNT(*) AS n FROM tickets")).toBe(2);
    expect(await count("SELECT COUNT(*) AS n FROM notifications WHERE kind = 'booking_confirmed'")).toBe(1);
  });

  it("rejects webhooks with a bad signature, and records a failed payment once while the hold stays open", async () => {
    const event = await createEvent(app, admin, { price: 500, seats_available: 10 });
    const held = await book(guest, event.id, 1);
    const order = await openOrder(guest, held.body.id);
    const failed = paymentEvent("payment.failed", order.body.order_id, "pay_FAILED1234");

    expect((await webhook(failed, "wrong-secret")).status).toBe(400);
    expect((await webhook(failed)).status).toBe(200);
    expect((await webhook(failed)).status).toBe(200);
    expect(await count("SELECT COUNT(*) AS n FROM notifications WHERE kind = 'payment_failed'")).toBe(1);
    const shown = await request(app).get(`/api/bookings/${held.body.id}`).set(guest.auth);
    expect(shown.body).toMatchObject({ status: "pending", payment: { status: "requires_payment", failure_message: "Payment was declined by the bank." } });

    // The guest can still pay before the hold lapses.
    expect((await verify(guest, signed(order.body.order_id))).body.status).toBe("confirmed");
  });

  it("refuses to open an order for an expired hold", async () => {
    const event = await createEvent(app, admin, { price: 500, seats_available: 3 });
    const held = await book(guest, event.id, 3);
    clock.advance(5 * 60_000 + 1);
    const late = await openOrder(guest, held.body.id);
    expect(late.status).toBe(409);
    expect(late.body.type).toBe("urn:nocturne:problem:hold-expired");
    expect(await seatsLeft(event.id)).toBe(3);
  });

  it("answers 503, holding nothing, when the Razorpay keys are missing", async () => {
    const event = await createEvent(app, admin, { price: 500, seats_available: 3 });
    const response = await request(unconfigured.app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 1 });
    expect(response.status).toBe(503);
    expect(response.body.type).toBe("urn:nocturne:problem:payments-not-configured");
    expect(await seatsLeft(event.id)).toBe(3);
    expect((await request(unconfigured.app).post("/api/payments/orders").set(guest.auth).send({ booking_id: 1 })).status).toBe(503);
  });
});

describe("QR passes and door check-in", () => {
  it("shows the booker one pass per seat with a signed QR token", async () => {
    const event = await createEvent(app, admin, { price: 500, seats_available: 10 });
    const booking = await bookAndPay(guest, event.id, 2);
    expect(booking.issued_tickets).toHaveLength(2);
    expect(booking.issued_tickets[0]).toMatchObject({ seat_number: 1, seats: 2, status: "valid", ticket_code: expect.stringMatching(/^NCT-/) });
    expect(booking.issued_tickets[1].qr_token).toMatch(new RegExp(`^${booking.issued_tickets[1].ticket_code}\\.[A-Za-z0-9_-]{43}$`));
  });

  it("admits a valid ticket once, then answers 409 with when it was used", async () => {
    const event = await createEvent(app, admin, { price: 500, seats_available: 10 });
    const [pass] = (await bookAndPay(guest, event.id, 2)).issued_tickets;
    const scan = () => request(app).post("/api/admin/tickets/check-in").set(admin.auth).send({ code: pass.qr_token });

    const first = await scan();
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({
      ticket: { ticket_code: pass.ticket_code, status: "checked_in", seat_number: 1, seats: 2, guest_name: "Mira Kapoor" },
      count: { checked_in: 1, admissible: 2 },
    });
    clock.advance(60_000);
    const second = await scan();
    expect(second.status).toBe(409);
    expect(second.body).toMatchObject({ type: "urn:nocturne:problem:already-checked-in", checked_in_at: "2027-01-01T10:00:00.000Z" });
  });

  it("admits one of two simultaneous scans of the same pass", async () => {
    const event = await createEvent(app, admin, { price: 0, seats_available: 10 });
    await book(guest, event.id, 1);
    const [pass] = (await request(app).get("/api/bookings/me").set(guest.auth)).body[0].issued_tickets;
    const scans = await Promise.all(
      Array.from({ length: 5 }, () => request(app).post("/api/admin/tickets/check-in").set(admin.auth).send({ code: pass.qr_token })),
    );
    expect(scans.map((s) => s.status).sort()).toEqual([200, 409, 409, 409, 409]);
  });

  it("rejects a cancelled ticket, a tampered QR and an unknown code", async () => {
    const event = await createEvent(app, admin, { price: 0, seats_available: 10 });
    const booking = (await book(guest, event.id, 1)).body;
    const [pass] = (await request(app).get("/api/bookings/me").set(guest.auth)).body[0].issued_tickets;
    await request(app).post(`/api/bookings/${booking.id}/cancel`).set(guest.auth);

    const door = (code: string) => request(app).post("/api/admin/tickets/check-in").set(admin.auth).send({ code });
    const cancelled = await door(pass.qr_token);
    expect(cancelled.status).toBe(409);
    expect(cancelled.body.type).toBe("urn:nocturne:problem:ticket-cancelled");

    const tampered = await door(`${pass.ticket_code}.${"A".repeat(43)}`);
    expect(tampered.status).toBe(400);
    expect(tampered.body.type).toBe("urn:nocturne:problem:invalid-ticket-signature");
    expect((await door("NCT-AAAA-BBBB-CCCC")).status).toBe(404);
    expect((await door("hello")).status).toBe(400);
  });

  it("issues passes for confirmed bookings made before tickets existed", async () => {
    const event = await createEvent(app, admin, { price: 0, seats_available: 10 });
    const booking = (await book(guest, event.id, 2)).body;
    await harness.pool.query("DELETE FROM tickets");
    const mine = (await request(app).get("/api/bookings/me").set(guest.auth)).body;
    expect(mine[0].issued_tickets).toHaveLength(2);
    expect(await count("SELECT COUNT(*) AS n FROM tickets WHERE booking_id = $1", [booking.id])).toBe(2);
  });
});

describe("notification ownership", () => {
  it("lets nobody read or mark another guest's notifications", async () => {
    const event = await createEvent(app, admin, { price: 0, seats_available: 10 });
    await book(guest, event.id, 1);
    const mine = (await request(app).get("/api/notifications").set(guest.auth)).body.items;
    const note = mine.find((n: { kind: string }) => n.kind === "booking_confirmed");
    expect(note).toBeDefined();

    const other = await registerGuest(app, "Nosy Neighbour");
    const theirs = (await request(app).get("/api/notifications").set(other.auth)).body.items;
    expect(theirs.some((n: { id: number }) => n.id === note.id)).toBe(false);
    expect((await request(app).patch(`/api/notifications/${note.id}/read`).set(other.auth)).status).toBe(404);
    await request(app).patch("/api/notifications/read-all").set(other.auth);
    const after = (await request(app).get("/api/notifications").set(guest.auth)).body;
    expect(after.items.find((n: { id: number }) => n.id === note.id).read_at).toBeNull();

    const read = await request(app).patch(`/api/notifications/${note.id}/read`).set(guest.auth);
    expect(read.status).toBe(200);
    expect(read.body.read_at).not.toBeNull();
  });
});
