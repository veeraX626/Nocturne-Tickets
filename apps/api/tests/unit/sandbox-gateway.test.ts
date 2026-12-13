import { describe, expect, it } from "vitest";

import { cardBrand, luhnValid } from "../../src/payments/cards.js";
import { SANDBOX_OTP, SandboxGateway } from "../../src/payments/sandbox-gateway.js";

const card = (number: string) => ({ number, expMonth: 12, expYear: 2030, cvc: "123", holder: "Mira" });

describe("card helpers", () => {
  it("checks the Luhn digit", () => {
    expect(luhnValid("4242424242424242")).toBe(true);
    expect(luhnValid("4242424242424241")).toBe(false);
    expect(luhnValid("12")).toBe(false);
  });

  it("names the card brand", () => {
    expect(cardBrand("4242424242424242")).toBe("visa");
    expect(cardBrand("5555555555554444")).toBe("mastercard");
    expect(cardBrand("378282246310005")).toBe("amex");
    expect(cardBrand("6522940000000005")).toBe("rupay");
    expect(cardBrand("9999999999999995")).toBe("card");
  });
});

describe("SandboxGateway", () => {
  const gateway = new SandboxGateway();

  it("opens an intent with a sandbox reference and no redirect", async () => {
    const intent = await gateway.createIntent({
      paymentId: 1,
      reference: "K7QF-2MXD",
      description: "2 × Ragas After Midnight",
      amountPaise: 250_000,
      unitAmountPaise: 125_000,
      quantity: 2,
      currency: "inr",
      customerEmail: "mira@example.com",
      idempotencyKey: "payment-1",
    });
    expect(intent.gatewayRef).toMatch(/^sbx_pi_[a-z0-9]{24}$/);
    expect(intent.checkoutUrl).toBeNull();
  });

  it.each([
    ["4242424242424242", "succeeded", "visa"],
    ["5555555555554444", "succeeded", "mastercard"],
    ["4000000000000002", "card_declined", "visa"],
    ["4000000000009995", "insufficient_funds", "visa"],
    ["4000000000000069", "expired_card", "visa"],
    ["4000000000000127", "incorrect_cvc", "visa"],
    ["4000002760003184", "requires_action", "visa"],
    ["4111111111111111", "card_not_supported", "visa"],
  ])("answers %s with %s", async (number, expected, brand) => {
    const outcome = await gateway.chargeCard("sbx_pi_x", card(number));
    const label = outcome.kind === "declined" ? outcome.code : outcome.kind;
    expect(label).toBe(expected);
    expect(outcome.brand).toBe(brand);
    expect(outcome.last4).toBe(number.slice(-4));
  });

  it("completes a challenged payment with the sandbox one-time password only", async () => {
    expect((await gateway.verifyChallenge("sbx_pi_x", SANDBOX_OTP)).kind).toBe("succeeded");
    expect((await gateway.verifyChallenge("sbx_pi_x", "000000")).kind).toBe("declined");
  });

  it("refunds with a refund reference", async () => {
    const refund = await gateway.refund({ gatewayRef: "sbx_pi_x", gatewayPaymentRef: "sbx_ch_x", amountPaise: 100, idempotencyKey: "r1" });
    expect(refund.refundRef).toMatch(/^sbx_re_/);
  });
});
