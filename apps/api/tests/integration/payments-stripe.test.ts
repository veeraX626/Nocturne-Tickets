import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { FixedClock } from "../../src/domain/clock.js";
import { StripeGateway } from "../../src/payments/stripe-gateway.js";
import { createEvent, registerGuest, signInAdmin, TEST_CARD, type Session } from "../support/factories.js";
import { FakeStripe, WEBHOOK_SECRET } from "../support/fake-stripe.js";
import { resetDatabase, startHarness } from "../support/harness.js";

const clock = new FixedClock("2027-01-01T10:00:00Z");
let stripe = new FakeStripe();
const gateway = new StripeGateway({ webhookSecret: WEBHOOK_SECRET, publicWebUrl: "http://localhost:5174" }, {
  get checkout() { return stripe.checkout; },
  get refunds() { return stripe.refunds; },
  get webhooks() { return stripe.webhooks; },
});
const harness = startHarness({ clock, gateway }, { JWT_EXPIRES_IN: "365d" });
const app = harness.app;
afterAll(() => harness.close());

let admin: Session;
let guest: Session;
beforeEach(async () => {
  clock.set("2027-01-01T10:00:00Z");
  stripe = new FakeStripe();
  await resetDatabase(harness.pool);
  admin = await signInAdmin(app, harness.pool);
  guest = await registerGuest(app);
});

const book = async (tickets = 2, seats = 10) => {
  const event = await createEvent(app, admin, { price: 1250, seats_available: seats });
  const response = await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets });
  return { event, booking: response.body, response };
};
const deliver = (payload: string, signature?: string) => {
  const call = request(app).post("/api/payments/webhooks/stripe").set("Content-Type", "application/json");
  return (signature ? call.set("Stripe-Signature", signature) : call).send(payload);
};
const show = async (id: number) => (await request(app).get(`/api/bookings/${id}`).set(guest.auth)).body;
const seatsLeft = async (id: number) => (await request(app).get(`/api/events/${id}`).set(admin.auth)).body.seats_available as number;

describe("paying through Stripe Checkout", () => {
  it("sends the guest to Stripe's hosted page instead of taking card details", async () => {
    const { booking, response } = await book();
    expect(response.status).toBe(201);
    expect(booking.payment).toMatchObject({ gateway: "stripe", status: "requires_payment", checkout_url: expect.stringMatching(/^https:\/\/checkout\.stripe\.test\//) });

    const card = await request(app).post(`/api/payments/${booking.payment.id}/confirm`).set(guest.auth).send({ card: TEST_CARD });
    expect(card.status).toBe(409);
    expect(card.body).toMatchObject({ type: "urn:nocturne:problem:use-hosted-checkout", checkout_url: booking.payment.checkout_url });
  });

  it("confirms the booking when Stripe's signed webhook says it was paid, once", async () => {
    const { booking } = await book();
    const delivery = stripe.delivery("checkout.session.completed", stripe.pay(booking.payment.gateway_ref), "evt_paid");
    expect((await deliver(delivery.payload, delivery.signature)).status).toBe(200);
    expect((await deliver(delivery.payload, delivery.signature)).status).toBe(200); // redelivered

    expect(await show(booking.id)).toMatchObject({ status: "confirmed", payment: { status: "succeeded" } });
    const ledger = (await request(app).get(`/api/payments/${booking.payment.id}/ledger`).set(admin.auth)).body;
    expect(ledger.map((e: { kind: string }) => e.kind)).toEqual(["charge"]);
  });

  it("rejects a webhook whose signature does not verify", async () => {
    const { booking } = await book();
    const delivery = stripe.delivery("checkout.session.completed", stripe.pay(booking.payment.gateway_ref));
    const forged = await deliver(delivery.payload.replace("complete", "COMPLETE"), delivery.signature);
    expect(forged.status).toBe(400);
    expect(forged.body.type).toBe("urn:nocturne:problem:invalid-signature");
    expect((await deliver(delivery.payload)).status).toBe(400);
    expect((await show(booking.id)).status).toBe("pending");
  });

  it("settles on return from Stripe even before the webhook arrives", async () => {
    const { booking } = await book();
    stripe.pay(booking.payment.gateway_ref);
    const synced = await request(app).post(`/api/payments/${booking.payment.id}/sync`).set(guest.auth);
    expect(synced.status).toBe(200);
    expect(synced.body).toMatchObject({ status: "confirmed", payment: { status: "succeeded", card_brand: "visa", card_last4: "4242" } });
  });

  it("leaves the hold alone when the guest comes back without paying", async () => {
    const { booking } = await book();
    const synced = await request(app).post(`/api/payments/${booking.payment.id}/sync`).set(guest.auth);
    expect(synced.body.status).toBe("pending");
  });

  it("expires the hold when Stripe says the session expired", async () => {
    const { event, booking } = await book(3, 5);
    const session = stripe.sessions.get(booking.payment.gateway_ref)!;
    const delivery = stripe.delivery("checkout.session.expired", { ...session, status: "expired" });
    await deliver(delivery.payload, delivery.signature);
    expect((await show(booking.id)).status).toBe("expired");
    expect(await seatsLeft(event.id)).toBe(5);
  });

  it("closes the Stripe session when a hold is cancelled", async () => {
    const { booking } = await book();
    await request(app).post(`/api/bookings/${booking.id}/cancel`).set(guest.auth);
    expect(stripe.calls.some((c) => c.method === "sessions.expire")).toBe(true);
  });

  it("refunds through Stripe when a paid booking is cancelled", async () => {
    const { booking } = await book();
    stripe.pay(booking.payment.gateway_ref);
    await request(app).post(`/api/payments/${booking.payment.id}/sync`).set(guest.auth);
    const cancelled = await request(app).post(`/api/bookings/${booking.id}/cancel`).set(guest.auth);
    expect(cancelled.body).toMatchObject({ status: "cancelled", payment: { status: "refunded", refunded_amount: 2500 } });
    expect(stripe.calls.find((c) => c.method === "refunds.create")).toMatchObject({ params: { payment_intent: `pi_test_${booking.payment.gateway_ref}`, amount: 250_000 } });
  });

  it("a payment that lands after the hold lapsed re-takes the seats if they are still free", async () => {
    const { event, booking } = await book(2, 10);
    clock.advance(11 * 60_000);
    await harness.container.sweeper.sweep();
    const delivery = stripe.delivery("checkout.session.completed", stripe.pay(booking.payment.gateway_ref));
    expect((await deliver(delivery.payload, delivery.signature)).status).toBe(200);
    expect(await show(booking.id)).toMatchObject({ status: "confirmed", payment: { status: "succeeded" } });
    expect(await seatsLeft(event.id)).toBe(8);
  });

  it("…and refunds at once if those seats were sold to someone else meanwhile", async () => {
    const { event, booking } = await book(2, 2);
    clock.advance(11 * 60_000);
    await harness.container.sweeper.sweep();
    const other = await registerGuest(app, "Quicker Guest");
    await request(app).post(`/api/events/${event.id}/book`).set(other.auth).send({ tickets: 2 });

    const delivery = stripe.delivery("checkout.session.completed", stripe.pay(booking.payment.gateway_ref));
    await deliver(delivery.payload, delivery.signature);
    expect(await show(booking.id)).toMatchObject({ status: "expired", payment: { status: "refunded", refunded_amount: 2500 } });
  });

  it("only takes webhooks for the gateway that is switched on", async () => {
    expect((await request(app).post("/api/payments/webhooks/sandbox").send("{}")).status).toBe(404);
  });
});
