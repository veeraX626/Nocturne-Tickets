/**
 * The payment gateway port. The payment service only ever talks to this
 * interface; the sandbox and Stripe adapters implement it.
 */
import type { GatewayName } from "../domain/payment.js";

export interface IntentRequest {
  paymentId: number;
  /** The booking reference, shown on statements and in the gateway's dashboard. */
  reference: string;
  description: string;
  amountPaise: number;
  unitAmountPaise: number;
  quantity: number;
  currency: string;
  customerEmail: string;
  /** Repeating a request with the same key must not open a second payment. */
  idempotencyKey: string;
}

export interface IntentCreated {
  gatewayRef: string;
  /** Where to send the guest to pay (hosted checkout), or null when cards are entered here. */
  checkoutUrl: string | null;
}

export interface Card {
  number: string;
  expMonth: number;
  expYear: number;
  cvc: string;
  holder: string;
}

export type ChargeOutcome =
  | { kind: "succeeded"; brand: string; last4: string; gatewayPaymentRef: string }
  | { kind: "declined"; code: string; message: string; brand: string; last4: string }
  | { kind: "requires_action"; brand: string; last4: string };

export interface RefundRequest {
  gatewayRef: string;
  gatewayPaymentRef: string | null;
  amountPaise: number;
  idempotencyKey: string;
}

/** What the gateway currently says about a hosted checkout. */
export type CheckoutState =
  | { state: "open" }
  | { state: "paid"; gatewayPaymentRef: string; brand: string | null; last4: string | null }
  | { state: "expired" }
  /** The guest's attempt failed (declined, abandoned at the bank); they may try again while the hold lasts. */
  | { state: "failed"; gatewayPaymentRef: string; code: string; message: string };

/** A verified notification from the gateway, reduced to what the engine acts on. */
export interface GatewayEvent {
  id: string;
  type: string;
  gatewayRef: string | null;
  checkout: CheckoutState | null;
}

export interface PaymentGateway {
  readonly name: GatewayName;
  createIntent(request: IntentRequest): Promise<IntentCreated>;
  refund(request: RefundRequest): Promise<{ refundRef: string }>;
  /** Close an unpaid intent so it can no longer be paid. Best effort. */
  cancel(gatewayRef: string): Promise<void>;

  /** Card entry on our own page (the sandbox). Absent for hosted checkouts. */
  chargeCard?(gatewayRef: string, card: Card): Promise<ChargeOutcome>;
  verifyChallenge?(gatewayRef: string, otp: string): Promise<ChargeOutcome>;

  /** Hosted checkouts (Stripe): ask for the latest state, and verify webhooks. */
  retrieve?(gatewayRef: string): Promise<CheckoutState>;
  parseWebhook?(rawBody: Buffer, signature: string | undefined): GatewayEvent;

  /** Order-based checkouts (Razorpay): the order is created at the pay step, not with the hold. */
  readonly opensOnDemand?: boolean;
  /** False when the gateway's keys are missing: payments answer 503 rather than pretend. */
  readonly configured?: boolean;
  /** The public key the browser opens checkout with. */
  readonly publicKey?: string | undefined;
  /** Check the signature the browser brings back from checkout. */
  verifyCheckout?(gatewayRef: string, gatewayPaymentRef: string, signature: string): boolean;
}
