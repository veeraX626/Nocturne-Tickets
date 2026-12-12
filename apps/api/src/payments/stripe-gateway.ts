/**
 * Stripe adapter for the PaymentGateway port, using Stripe Checkout: the
 * guest pays on Stripe's hosted page, so card details never reach this API.
 * Outcomes arrive as signed webhooks (and are double-checked when the guest
 * returns), refunds go through the captured payment intent.
 */
import type Stripe from "stripe";

import type { CheckoutState, GatewayEvent, IntentCreated, IntentRequest, PaymentGateway, RefundRequest } from "./gateway.js";

/** The slice of the Stripe client this adapter uses (the real client satisfies it; tests pass a fake). */
export interface StripeClient {
  checkout: {
    sessions: {
      create(params: Stripe.Checkout.SessionCreateParams, options?: Stripe.RequestOptions): Promise<Stripe.Checkout.Session>;
      retrieve(id: string, params?: Stripe.Checkout.SessionRetrieveParams): Promise<Stripe.Checkout.Session>;
      expire(id: string): Promise<Stripe.Checkout.Session>;
    };
  };
  refunds: {
    create(params: Stripe.RefundCreateParams, options?: Stripe.RequestOptions): Promise<Stripe.Refund>;
  };
  webhooks: {
    constructEvent(payload: string | Buffer, header: string, secret: string): Stripe.Event;
  };
}

const intentId = (value: string | Stripe.PaymentIntent | null): string | null =>
  value === null ? null : typeof value === "string" ? value : value.id;

export class StripeGateway implements PaymentGateway {
  readonly name = "stripe" as const;

  constructor(
    private readonly settings: { webhookSecret: string; publicWebUrl: string },
    private readonly stripe: StripeClient,
  ) {}

  async createIntent(request: IntentRequest): Promise<IntentCreated> {
    const back = `${this.settings.publicWebUrl}/tickets?payment=${request.paymentId}`;
    const session = await this.stripe.checkout.sessions.create(
      {
        mode: "payment",
        customer_email: request.customerEmail,
        client_reference_id: request.reference,
        metadata: { payment_id: String(request.paymentId), booking_reference: request.reference },
        line_items: [
          {
            quantity: request.quantity,
            price_data: {
              currency: request.currency,
              unit_amount: request.unitAmountPaise,
              product_data: { name: request.description },
            },
          },
        ],
        success_url: `${back}&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${back}&cancelled=1`,
      },
      { idempotencyKey: request.idempotencyKey },
    );
    if (!session.url) throw new Error("Stripe did not return a checkout URL");
    return { gatewayRef: session.id, checkoutUrl: session.url };
  }

  async retrieve(gatewayRef: string): Promise<CheckoutState> {
    const session = await this.stripe.checkout.sessions.retrieve(gatewayRef, { expand: ["payment_intent.payment_method"] });
    if (session.status === "expired") return { state: "expired" };
    if (session.status === "complete" && session.payment_status === "paid") {
      const intent = session.payment_intent as Stripe.PaymentIntent | string | null;
      const method = typeof intent === "object" && intent ? (intent.payment_method as Stripe.PaymentMethod | null) : null;
      return {
        state: "paid",
        gatewayPaymentRef: intentId(intent) ?? gatewayRef,
        brand: method?.card?.brand ?? null,
        last4: method?.card?.last4 ?? null,
      };
    }
    return { state: "open" };
  }

  async refund(request: RefundRequest): Promise<{ refundRef: string }> {
    if (!request.gatewayPaymentRef) throw new Error("No Stripe payment intent to refund");
    const refund = await this.stripe.refunds.create(
      { payment_intent: request.gatewayPaymentRef, amount: request.amountPaise },
      { idempotencyKey: request.idempotencyKey },
    );
    return { refundRef: refund.id };
  }

  async cancel(gatewayRef: string): Promise<void> {
    await this.stripe.checkout.sessions.expire(gatewayRef);
  }

  /** Verify Stripe's signature over the raw body, then keep only what the engine acts on. */
  parseWebhook(rawBody: Buffer, signature: string | undefined): GatewayEvent {
    if (!signature) throw new Error("Missing Stripe-Signature header");
    const event = this.stripe.webhooks.constructEvent(rawBody, signature, this.settings.webhookSecret);
    if (!event.type.startsWith("checkout.session.")) {
      return { id: event.id, type: event.type, gatewayRef: null, checkout: null };
    }
    const session = event.data.object as Stripe.Checkout.Session;
    let checkout: CheckoutState | null = null;
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
        checkout =
          session.payment_status === "paid"
            ? { state: "paid", gatewayPaymentRef: intentId(session.payment_intent) ?? session.id, brand: null, last4: null }
            : { state: "open" };
        break;
      case "checkout.session.expired":
      case "checkout.session.async_payment_failed":
        checkout = { state: "expired" };
        break;
    }
    return { id: event.id, type: event.type, gatewayRef: session.id, checkout };
  }
}
