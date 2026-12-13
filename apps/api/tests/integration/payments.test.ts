import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { FixedClock } from "../../src/domain/clock.js";
import { bookAndPay, createEvent, registerGuest, signInAdmin, TEST_CARD, type Session } from "../support/factories.js";
import { TroubledGateway } from "../support/gateways.js";
import { resetDatabase, startHarness } from "../support/harness.js";

const clock = new FixedClock("2027-01-01T10:00:00Z");
const gateway = new TroubledGateway();
const harness = startHarness({ clock, gateway }, { JWT_EXPIRES_IN: "365d", HOLD_MINUTES: "10" });
const app = harness.app;
afterAll(() => harness.close());

let admin: Session;
let guest: Session;
beforeEach(async () => {
  clock.set("2027-01-01T10:00:00Z");
  Object.assign(gateway, { failIntents: false, failRefunds: 0, refunds: 0, cancels: [] });
  await resetDatabase(harness.pool);
  admin = await signInAdmin(app, harness.pool);
  guest = await registerGuest(app);
});

const seatsLeft = async (id: number) => (await request(app).get(`/api/events/${id}`).set(admin.auth)).body.seats_available as number;
const book = (session: Session, eventId: number, tickets: number) =>
  request(app).post(`/api/events/${eventId}/book`).set(session.auth).send({ tickets });
const confirm = (session: Session, paymentId: number, body: object) =>
  request(app).post(`/api/payments/${paymentId}/confirm`).set(session.auth).send(body);
const ledger = async (paymentId: number) =>
  (await request(app).get(`/api/payments/${paymentId}/ledger`).set(admin.auth)).body.map((t: { kind: string }) => t.kind);

describe("booking a priced event opens a payment", () => {
  it("holds the seats and returns a payment to complete", async () => {
    const event = await createEvent(app, admin, { price: 1250, seats_available: 10 });
    const response = await book(guest, event.id, 2);
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      status: "pending",
      cancellable: true,
      hold_expires_at: "2027-01-01T10:10:00.000Z",
      payment: {
        id: expect.any(Number),
        status: "requires_payment",
        gateway: "sandbox",
        amount: 2500,
        currency: "inr",
        checkout_url: null,
        card_brand: null,
        card_last4: null,
        refunded_amount: 0,
        next_action: null,
      },
    });
    expect(await seatsLeft(event.id)).toBe(8);
  });

  it("gives the seats back if the gateway cannot open a payment", async () => {
    const event = await createEvent(app, admin, { price: 1250, seats_available: 10 });
    gateway.failIntents = true;
    const response = await book(guest, event.id, 2);
    expect(response.status).toBe(502);
    expect(response.body.type).toBe("urn:nocturne:problem:payment-gateway-unavailable");
    expect(await seatsLeft(event.id)).toBe(10);
    const { rows } = await harness.pool.query("SELECT status FROM bookings");
    expect(rows).toEqual([{ status: "cancelled" }]);
  });
});

describe("POST /api/payments/:id/confirm with a card", () => {
  it("charges the test card, confirms the booking and records the charge", async () => {
    const event = await createEvent(app, admin, { price: 1250, seats_available: 10 });
    const booking = (await book(guest, event.id, 2)).body;
    const response = await confirm(guest, booking.payment.id, { card: TEST_CARD });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: booking.id,
      status: "confirmed",
      hold_expires_at: null,
      payment: { status: "succeeded", card_brand: "visa", card_last4: "4242", amount: 2500 },
    });
    expect(await ledger(booking.payment.id)).toEqual(["charge"]);
    expect(await seatsLeft(event.id)).toBe(8);
  });

  it("never stores the card number or security code", async () => {
    const event = await createEvent(app, admin, { price: 100 });
    const booking = (await book(guest, event.id, 1)).body;
    await confirm(guest, booking.payment.id, { card: TEST_CARD });
    const dump = await harness.pool.query(
      "SELECT row_to_json(p)::text AS p, (SELECT json_agg(t)::text FROM payment_transactions t) AS t FROM payments p",
    );
    const text = JSON.stringify(dump.rows);
    expect(text).not.toContain("4242424242424242");
    expect(text).not.toContain('"123"');
  });

  it("answers a declined card with 402, keeps the hold and lets the guest try another card", async () => {
    const event = await createEvent(app, admin, { price: 500, seats_available: 5 });
    const booking = (await book(guest, event.id, 1)).body;

    const declined = await confirm(guest, booking.payment.id, { card: { ...TEST_CARD, number: "4000000000000002" } });
    expect(declined.status).toBe(402);
    expect(declined.body).toMatchObject({ type: "urn:nocturne:problem:payment-declined", decline_code: "card_declined" });
    const poor = await confirm(guest, booking.payment.id, { card: { ...TEST_CARD, number: "4000000000009995" } });
    expect(poor.body.decline_code).toBe("insufficient_funds");

    const mine = (await request(app).get(`/api/bookings/${booking.id}`).set(guest.auth)).body;
    expect(mine).toMatchObject({ status: "pending", payment: { status: "requires_payment", failure_message: expect.any(String) } });

    const paid = await confirm(guest, booking.payment.id, { card: TEST_CARD });
    expect(paid.body.status).toBe("confirmed");
    expect(await ledger(booking.payment.id)).toEqual(["decline", "decline", "charge"]);
  });

  it.each([
    [{ ...TEST_CARD, number: "4242424242424241" }, "card.number"],
    [{ ...TEST_CARD, cvc: "12" }, "card.cvc"],
    [{ ...TEST_CARD, exp_month: 13 }, "card.exp_month"],
    [{ ...TEST_CARD, exp_year: 2026, exp_month: 12 }, "card.exp_year"],
  ])("refuses an invalid card with 422 (%#)", async (card, field) => {
    const event = await createEvent(app, admin, { price: 500 });
    const booking = (await book(guest, event.id, 1)).body;
    const response = await confirm(guest, booking.payment.id, { card });
    expect(response.status).toBe(422);
    expect(response.body.errors.map((e: { field: string }) => e.field)).toContain(field);
  });

  it("asks for a one-time password when the bank challenges the card", async () => {
    const event = await createEvent(app, admin, { price: 500 });
    const booking = (await book(guest, event.id, 1)).body;
    const challenged = await confirm(guest, booking.payment.id, { card: { ...TEST_CARD, number: "4000002760003184" } });
    expect(challenged.status).toBe(200);
    expect(challenged.body).toMatchObject({
      status: "pending",
      payment: { status: "requires_action", next_action: { type: "otp", message: expect.any(String) } },
    });

    const wrong = await confirm(guest, booking.payment.id, { otp: "000000" });
    expect(wrong.status).toBe(402);
    expect(wrong.body).toMatchObject({ type: "urn:nocturne:problem:otp-incorrect", attempts_left: 2 });

    const right = await confirm(guest, booking.payment.id, { otp: "123456" });
    expect(right.status).toBe(200);
    expect(right.body).toMatchObject({ status: "confirmed", payment: { status: "succeeded", card_last4: "3184" } });
    expect(await ledger(booking.payment.id)).toEqual(["challenge", "charge"]);
  });

  it("drops the challenge after three wrong passwords", async () => {
    const event = await createEvent(app, admin, { price: 500 });
    const booking = (await book(guest, event.id, 1)).body;
    await confirm(guest, booking.payment.id, { card: { ...TEST_CARD, number: "4000002760003184" } });
    await confirm(guest, booking.payment.id, { otp: "000000" });
    await confirm(guest, booking.payment.id, { otp: "000000" });
    const third = await confirm(guest, booking.payment.id, { otp: "000000" });
    expect(third.status).toBe(402);
    expect(third.body.type).toBe("urn:nocturne:problem:authentication-failed");
    const otpNow = await confirm(guest, booking.payment.id, { otp: "123456" });
    expect(otpNow.status).toBe(409);
    expect(otpNow.body.type).toBe("urn:nocturne:problem:no-challenge");
  });

  it("is only for the guest who booked", async () => {
    const event = await createEvent(app, admin, { price: 500 });
    const booking = (await book(guest, event.id, 1)).body;
    const stranger = await registerGuest(app, "Stranger");
    expect((await confirm(stranger, booking.payment.id, { card: TEST_CARD })).status).toBe(404);
    expect((await confirm(guest, 99_999, { card: TEST_CARD })).status).toBe(404);
  });

  it("cannot charge a payment twice, even when the guest double-clicks", async () => {
    const event = await createEvent(app, admin, { price: 500 });
    const booking = (await book(guest, event.id, 1)).body;
    const results = await Promise.all(Array.from({ length: 8 }, () => confirm(guest, booking.payment.id, { card: TEST_CARD })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409, 409, 409, 409, 409, 409]);
    expect(results.find((r) => r.status === 409)!.body.type).toBe("urn:nocturne:problem:already-paid");
    expect(await ledger(booking.payment.id)).toEqual(["charge"]);
  });

  it("validates the body: a card or a one-time password", async () => {
    const event = await createEvent(app, admin, { price: 500 });
    const booking = (await book(guest, event.id, 1)).body;
    expect((await confirm(guest, booking.payment.id, {})).status).toBe(422);
  });
});

describe("seat holds run out", () => {
  it("refuses payment once the hold has expired and puts the seats back on sale", async () => {
    const event = await createEvent(app, admin, { price: 500, seats_available: 4 });
    const booking = (await book(guest, event.id, 3)).body;
    clock.advance(10 * 60_000);
    const response = await confirm(guest, booking.payment.id, { card: TEST_CARD });
    expect(response.status).toBe(409);
    expect(response.body.type).toBe("urn:nocturne:problem:hold-expired");
    expect(await seatsLeft(event.id)).toBe(4);
    const mine = (await request(app).get(`/api/bookings/${booking.id}`).set(guest.auth)).body;
    expect(mine).toMatchObject({ status: "expired", cancellable: false, payment: { status: "canceled" } });
  });

  it("shows a lapsed hold as expired even before the sweeper has run", async () => {
    const event = await createEvent(app, admin, { price: 500 });
    const booking = (await book(guest, event.id, 1)).body;
    clock.advance(11 * 60_000);
    const mine = (await request(app).get(`/api/bookings/${booking.id}`).set(guest.auth)).body;
    expect(mine).toMatchObject({ status: "expired", cancellable: false });
  });

  it("the sweeper expires lapsed holds, returns their seats and voids their payments", async () => {
    const event = await createEvent(app, admin, { price: 500, seats_available: 10 });
    const lapsed = (await book(guest, event.id, 3)).body;
    const paid = await bookAndPay(app, guest, event.id, 2);
    clock.advance(5 * 60_000);
    const fresh = (await book(guest, event.id, 1)).body;
    clock.advance(6 * 60_000);

    const report = await harness.container.sweeper.sweep();
    expect(report).toEqual({ expired: 1, refunded: 0 });
    expect(await seatsLeft(event.id)).toBe(7);
    const statuses = async (id: number) => (await request(app).get(`/api/bookings/${id}`).set(guest.auth)).body.status;
    expect(await statuses(lapsed.id)).toBe("expired");
    expect(await statuses(paid.id)).toBe("confirmed");
    expect(await statuses(fresh.id)).toBe("pending");
    expect(gateway.cancels).toEqual([lapsed.payment.gateway_ref ?? expect.any(String)]);
    expect(await ledger(lapsed.payment.id)).toEqual(["void"]);
  });
});

describe("cancelling and refunds", () => {
  it("cancelling an unpaid hold releases the seats and voids the payment", async () => {
    const event = await createEvent(app, admin, { price: 500, seats_available: 5 });
    const booking = (await book(guest, event.id, 2)).body;
    const response = await request(app).post(`/api/bookings/${booking.id}/cancel`).set(guest.auth);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: "cancelled", payment: { status: "canceled", refunded_amount: 0 } });
    expect(await seatsLeft(event.id)).toBe(5);
  });

  it("cancelling a paid booking refunds it in full", async () => {
    const event = await createEvent(app, admin, { price: 1250.5, seats_available: 5 });
    const booking = await bookAndPay(app, guest, event.id, 2);
    const response = await request(app).post(`/api/bookings/${booking.id}/cancel`).set(guest.auth);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: "cancelled", payment: { status: "refunded", refunded_amount: 2501 } });
    expect(await ledger(booking.payment.id)).toEqual(["charge", "refund"]);
    expect(await seatsLeft(event.id)).toBe(5);
  });

  it("keeps a refund the gateway could not make yet, and the sweeper retries it", async () => {
    const event = await createEvent(app, admin, { price: 500 });
    const booking = await bookAndPay(app, guest, event.id, 1);
    gateway.failRefunds = 1;
    const response = await request(app).post(`/api/bookings/${booking.id}/cancel`).set(guest.auth);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: "cancelled", payment: { status: "refund_pending" } });

    expect(await harness.container.sweeper.sweep()).toEqual({ expired: 0, refunded: 1 });
    const after = (await request(app).get(`/api/bookings/${booking.id}`).set(guest.auth)).body;
    expect(after.payment).toMatchObject({ status: "refunded", refunded_amount: 500 });
    expect(gateway.refunds).toBe(1);
  });

  it("withdrawing an event refunds paid bookings and voids unpaid holds", async () => {
    const event = await createEvent(app, admin, { price: 800, seats_available: 10 });
    const paid = await bookAndPay(app, guest, event.id, 2);
    const held = (await book(guest, event.id, 1)).body;
    expect((await request(app).delete(`/api/events/${event.id}`).set(admin.auth)).status).toBe(204);

    const show = async (id: number) => (await request(app).get(`/api/bookings/${id}`).set(guest.auth)).body;
    expect(await show(paid.id)).toMatchObject({ status: "cancelled", payment: { status: "refunded", refunded_amount: 1600 } });
    expect(await show(held.id)).toMatchObject({ status: "cancelled", payment: { status: "canceled" } });
  });
});

describe("GET /api/payments/:id/ledger", () => {
  it("is for admins only", async () => {
    const event = await createEvent(app, admin, { price: 500 });
    const booking = await bookAndPay(app, guest, event.id, 1);
    expect((await request(app).get(`/api/payments/${booking.payment.id}/ledger`).set(guest.auth)).status).toBe(403);
    const entries = (await request(app).get(`/api/payments/${booking.payment.id}/ledger`).set(admin.auth)).body;
    expect(entries[0]).toMatchObject({ kind: "charge", amount: 500, created_at: "2027-01-01T10:00:00.000Z" });
  });
});
