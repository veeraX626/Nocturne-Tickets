/**
 * Razorpay adapter for the PaymentGateway port, using Razorpay Standard
 * Checkout: the API creates an Order for the amount it computed, the browser
 * opens Razorpay's checkout for that order, and the result comes back signed.
 * Nothing the browser says is trusted without a valid HMAC-SHA256 signature:
 *
 *   checkout:  hex HMAC(key_secret,     "<order_id>|<payment_id>")
 *   webhook:   hex HMAC(webhook_secret, <raw request body>)
 *
 * Talks to the REST API with fetch, so there is no SDK to keep up to date.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

import type { CheckoutState, GatewayEvent, IntentCreated, IntentRequest, PaymentGateway, RefundRequest } from "./gateway.js";

export interface RazorpaySettings {
  keyId: string | undefined;
  keySecret: string | undefined;
  webhookSecret: string | undefined;
  apiBase?: string;
}

type Fetch = typeof fetch;

interface RazorpayPayment {
  id: string;
  order_id: string | null;
  status: string;
  card?: { network?: string; last4?: string } | null;
  error_code?: string | null;
  error_description?: string | null;
}

/** Constant-time comparison of two hex signatures. */
export function signaturesMatch(expectedHex: string, givenHex: string): boolean {
  const expected = Buffer.from(expectedHex, "utf8");
  const given = Buffer.from(givenHex.trim().toLowerCase(), "utf8");
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export const hmacHex = (secret: string, data: string | Buffer): string => createHmac("sha256", secret).update(data).digest("hex");

export class RazorpayGateway implements PaymentGateway {
  readonly name = "razorpay" as const;
  /** Orders are created when the guest reaches the pay step, not when seats are held. */
  readonly opensOnDemand = true;
  private readonly apiBase: string;

  constructor(
    private readonly settings: RazorpaySettings,
    private readonly http: Fetch = fetch,
  ) {
    this.apiBase = (settings.apiBase ?? "https://api.razorpay.com/v1").replace(/\/$/, "");
  }

  get configured(): boolean {
    return Boolean(this.settings.keyId && this.settings.keySecret);
  }

  /** The public key id the browser needs to open checkout. */
  get publicKey(): string | undefined {
    return this.settings.keyId;
  }

  private async call<T>(method: "GET" | "POST", path: string, body?: object, idempotencyKey?: string): Promise<T> {
    if (!this.configured) throw new Error("Razorpay keys are not configured");
    const auth = Buffer.from(`${this.settings.keyId}:${this.settings.keySecret}`).toString("base64");
    const headers: Record<string, string> = { Authorization: `Basic ${auth}`, Accept: "application/json" };
    if (body) headers["Content-Type"] = "application/json";
    if (idempotencyKey) headers["X-Razorpay-Idempotency-Key"] = idempotencyKey;
    const response = await this.http(`${this.apiBase}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : null,
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await response.json().catch(() => ({}))) as { error?: { description?: string } } & T;
    if (!response.ok) throw new Error(`Razorpay ${method} ${path} answered ${response.status}: ${json.error?.description ?? "no detail"}`);
    return json;
  }

  async createIntent(request: IntentRequest): Promise<IntentCreated> {
    const order = await this.call<{ id: string }>(
      "POST",
      "/orders",
      {
        amount: request.amountPaise,
        currency: request.currency.toUpperCase(),
        receipt: request.reference,
        notes: { payment_id: String(request.paymentId), booking_reference: request.reference },
      },
      request.idempotencyKey,
    );
    return { gatewayRef: order.id, checkoutUrl: null };
  }

  /** Was this "<order_id>|<payment_id>" really signed by Razorpay with our key secret? */
  verifyCheckout(orderId: string, paymentId: string, signature: string): boolean {
    if (!this.settings.keySecret) return false;
    return signaturesMatch(hmacHex(this.settings.keySecret, `${orderId}|${paymentId}`), signature);
  }

  async retrieve(gatewayRef: string): Promise<CheckoutState> {
    const { items } = await this.call<{ items: RazorpayPayment[] }>("GET", `/orders/${encodeURIComponent(gatewayRef)}/payments`);
    const captured = items.find((p) => p.status === "captured");
    return captured ? paid(captured) : { state: "open" };
  }

  async refund(request: RefundRequest): Promise<{ refundRef: string }> {
    if (!request.gatewayPaymentRef) throw new Error("No Razorpay payment to refund");
    const refund = await this.call<{ id: string }>(
      "POST",
      `/payments/${encodeURIComponent(request.gatewayPaymentRef)}/refund`,
      { amount: request.amountPaise },
      request.idempotencyKey,
    );
    return { refundRef: refund.id };
  }

  /** Razorpay orders cannot be closed; an unpaid one simply lapses. */
  async cancel(): Promise<void> {}

  parseWebhook(rawBody: Buffer, signature: string | undefined): GatewayEvent {
    if (!this.settings.webhookSecret) throw new Error("RAZORPAY_WEBHOOK_SECRET is not configured");
    if (!signature || !signaturesMatch(hmacHex(this.settings.webhookSecret, rawBody), signature)) {
      throw new Error("Bad X-Razorpay-Signature");
    }
    const body = JSON.parse(rawBody.toString("utf8")) as { event?: string; payload?: { payment?: { entity?: RazorpayPayment } } };
    const type = body.event ?? "unknown";
    const payment = body.payload?.payment?.entity;
    if (!payment?.order_id) return { id: `${type}:${payment?.id ?? "none"}`, type, gatewayRef: null, checkout: null };

    let checkout: CheckoutState | null = null;
    if (type === "payment.captured") checkout = paid(payment);
    if (type === "payment.failed") {
      checkout = {
        state: "failed",
        gatewayPaymentRef: payment.id,
        code: payment.error_code ?? "payment_failed",
        message: payment.error_description ?? "The payment did not go through.",
      };
    }
    // One fact per payment and event type, so a redelivery is recognised.
    return { id: `${type}:${payment.id}`, type, gatewayRef: payment.order_id, checkout };
  }
}

const paid = (payment: RazorpayPayment): CheckoutState => ({
  state: "paid",
  gatewayPaymentRef: payment.id,
  brand: payment.card?.network ?? null,
  last4: payment.card?.last4 ?? null,
});
