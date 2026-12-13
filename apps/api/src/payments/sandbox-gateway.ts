/**
 * A built-in payment gateway for development, tests and demos. It behaves
 * like a card processor's test mode: specific test card numbers approve,
 * decline or demand a one-time password, and no real money ever moves.
 */
import { randomBytes } from "node:crypto";

import { cardBrand, digitsOnly } from "./cards.js";
import type { Card, ChargeOutcome, IntentCreated, IntentRequest, PaymentGateway, RefundRequest } from "./gateway.js";

export const SANDBOX_OTP = "123456";

type Behaviour = { kind: "succeeded" } | { kind: "requires_action" } | { kind: "declined"; code: string; message: string };

/** The sandbox's test cards. Anything else is declined, so a real card number never "works". */
export const TEST_CARDS: Record<string, Behaviour> = {
  "4242424242424242": { kind: "succeeded" },
  "5555555555554444": { kind: "succeeded" },
  "6522940000000005": { kind: "succeeded" },
  "4000000000000002": { kind: "declined", code: "card_declined", message: "Your card was declined." },
  "4000000000009995": { kind: "declined", code: "insufficient_funds", message: "Your card has insufficient funds." },
  "4000000000000069": { kind: "declined", code: "expired_card", message: "Your card has expired." },
  "4000000000000127": { kind: "declined", code: "incorrect_cvc", message: "Your card's security code is incorrect." },
  "4000002760003184": { kind: "requires_action" },
};

const id = (prefix: string) => `${prefix}_${randomBytes(12).toString("hex")}`;

export class SandboxGateway implements PaymentGateway {
  readonly name = "sandbox" as const;

  async createIntent(_request: IntentRequest): Promise<IntentCreated> {
    return { gatewayRef: id("sbx_pi"), checkoutUrl: null };
  }

  async chargeCard(_gatewayRef: string, card: Card): Promise<ChargeOutcome> {
    const digits = digitsOnly(card.number);
    const brand = cardBrand(digits);
    const last4 = digits.slice(-4);
    const behaviour = TEST_CARDS[digits] ?? {
      kind: "declined",
      code: "card_not_supported",
      message: "The sandbox only accepts its test cards, such as 4242 4242 4242 4242.",
    };
    if (behaviour.kind === "succeeded") return { kind: "succeeded", brand, last4, gatewayPaymentRef: id("sbx_ch") };
    if (behaviour.kind === "requires_action") return { kind: "requires_action", brand, last4 };
    return { ...behaviour, brand, last4 };
  }

  async verifyChallenge(_gatewayRef: string, otp: string): Promise<ChargeOutcome> {
    if (otp === SANDBOX_OTP) return { kind: "succeeded", brand: "visa", last4: "3184", gatewayPaymentRef: id("sbx_ch") };
    return { kind: "declined", code: "otp_incorrect", message: "That one-time password is not right.", brand: "visa", last4: "3184" };
  }

  async refund(_request: RefundRequest): Promise<{ refundRef: string }> {
    return { refundRef: id("sbx_re") };
  }

  async cancel(_gatewayRef: string): Promise<void> {
    // Nothing to close: a sandbox intent only lives in our own database.
  }
}
