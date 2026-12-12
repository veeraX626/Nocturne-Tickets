import { describe, expect, it } from "vitest";

import { StripeGateway } from "../../src/payments/stripe-gateway.js";
import { FakeStripe, WEBHOOK_SECRET } from "../support/fake-stripe.js";

const setup = () => {
  const stripe = new FakeStripe();
  const gateway = new StripeGateway({ webhookSecret: WEBHOOK_SECRET, publicWebUrl: "https://nocturne.test" }, stripe);
  return { stripe, gateway };
};

const request = {
  paymentId: 7,
  reference: "K7QF-2MXD",
  description: "2 × Ragas After Midnight",
  amountPaise: 250_000,
  unitAmountPaise: 125_000,
  quantity: 2,
  currency: "inr",
  customerEmail: "mira@example.com",
  idempotencyKey: "nocturne-payment-7",
};

describe("StripeGateway", () => {
  it("opens a Checkout Session for the booking's tickets and returns Stripe's page", async () => {
    const { stripe, gateway } = setup();
    const intent = await gateway.createIntent(request);
    expect(intent).toEqual({ gatewayRef: "cs_test_1", checkoutUrl: "https://checkout.stripe.test/pay/cs_test_1" });

    const call = stripe.calls[0]!;
    expect(call.options).toEqual({ idempotencyKey: "nocturne-payment-7" });
    expect(call.params).toMatchObject({
      mode: "payment",
      customer_email: "mira@example.com",
      client_reference_id: "K7QF-2MXD",
      metadata: { payment_id: "7", booking_reference: "K7QF-2MXD" },
      line_items: [{ quantity: 2, price_data: { currency: "inr", unit_amount: 125_000, product_data: { name: "2 × Ragas After Midnight" } } }],
      success_url: "https://nocturne.test/tickets?payment=7&session_id={CHECKOUT_SESSION_ID}",
      cancel_url: "https://nocturne.test/tickets?payment=7&cancelled=1",
    });
  });

  it("reads a session as open, paid (with the card) or expired", async () => {
    const { stripe, gateway } = setup();
    const { gatewayRef } = await gateway.createIntent(request);
    expect(await gateway.retrieve(gatewayRef)).toEqual({ state: "open" });
    stripe.pay(gatewayRef);
    expect(await gateway.retrieve(gatewayRef)).toEqual({ state: "paid", gatewayPaymentRef: `pi_test_${gatewayRef}`, brand: "visa", last4: "4242" });
    await gateway.cancel(gatewayRef);
    expect(await gateway.retrieve(gatewayRef)).toEqual({ state: "expired" });
  });

  it("refunds the payment intent with the engine's idempotency key", async () => {
    const { stripe, gateway } = setup();
    const refund = await gateway.refund({ gatewayRef: "cs_1", gatewayPaymentRef: "pi_1", amountPaise: 2500, idempotencyKey: "nocturne-refund-7" });
    expect(refund.refundRef).toMatch(/^re_test_/);
    expect(stripe.calls[0]).toMatchObject({
      method: "refunds.create",
      params: { payment_intent: "pi_1", amount: 2500 },
      options: { idempotencyKey: "nocturne-refund-7" },
    });
  });

  it("refuses to refund without a payment intent", async () => {
    const { gateway } = setup();
    await expect(gateway.refund({ gatewayRef: "cs_1", gatewayPaymentRef: null, amountPaise: 1, idempotencyKey: "k" })).rejects.toThrow();
  });

  it("verifies webhook signatures and reads checkout events", async () => {
    const { stripe, gateway } = setup();
    const { gatewayRef } = await gateway.createIntent(request);
    const { payload, signature } = stripe.delivery("checkout.session.completed", stripe.pay(gatewayRef), "evt_1");
    expect(gateway.parseWebhook(Buffer.from(payload), signature)).toEqual({
      id: "evt_1",
      type: "checkout.session.completed",
      gatewayRef,
      checkout: { state: "paid", gatewayPaymentRef: `pi_test_${gatewayRef}`, brand: null, last4: null },
    });
  });

  it("maps an expired session and ignores events it does not act on", async () => {
    const { stripe, gateway } = setup();
    const { gatewayRef } = await gateway.createIntent(request);
    const session = stripe.sessions.get(gatewayRef)!;
    const expired = stripe.delivery("checkout.session.expired", { ...session, status: "expired" });
    expect(gateway.parseWebhook(Buffer.from(expired.payload), expired.signature).checkout).toEqual({ state: "expired" });
    const other = stripe.delivery("customer.created", session);
    expect(gateway.parseWebhook(Buffer.from(other.payload), other.signature).checkout).toBeNull();
  });

  it("rejects a forged or missing signature", async () => {
    const { stripe, gateway } = setup();
    const { gatewayRef } = await gateway.createIntent(request);
    const { payload, signature } = stripe.delivery("checkout.session.completed", stripe.pay(gatewayRef));
    expect(() => gateway.parseWebhook(Buffer.from(payload.replace("paid", "PAID")), signature)).toThrow();
    expect(() => gateway.parseWebhook(Buffer.from(payload), undefined)).toThrow();
  });
});
