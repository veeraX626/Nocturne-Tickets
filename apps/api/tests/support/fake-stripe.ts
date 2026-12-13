import Stripe from "stripe";

import type { StripeClient } from "../../src/payments/stripe-gateway.js";

export const WEBHOOK_SECRET = "whsec_test_nocturne";
const signer = new Stripe("sk_test_signing_only");

interface FakeSession {
  id: string;
  url: string;
  status: "open" | "complete" | "expired";
  payment_status: "unpaid" | "paid";
  payment_intent: string | null;
  metadata: Record<string, string>;
}

/** Just enough of Stripe's API for the adapter, recording every call. */
export class FakeStripe implements StripeClient {
  sessions = new Map<string, FakeSession>();
  calls: { method: string; params: unknown; options?: unknown }[] = [];
  private serial = 0;

  checkout = {
    sessions: {
      create: async (params: Stripe.Checkout.SessionCreateParams, options?: Stripe.RequestOptions) => {
        this.calls.push({ method: "sessions.create", params, options });
        const id = `cs_test_${++this.serial}`;
        const session: FakeSession = {
          id,
          url: `https://checkout.stripe.test/pay/${id}`,
          status: "open",
          payment_status: "unpaid",
          payment_intent: null,
          metadata: (params.metadata ?? {}) as Record<string, string>,
        };
        this.sessions.set(id, session);
        return session as unknown as Stripe.Checkout.Session;
      },
      retrieve: async (id: string, params?: Stripe.Checkout.SessionRetrieveParams) => {
        this.calls.push({ method: "sessions.retrieve", params: { id, ...params } });
        const session = this.sessions.get(id);
        if (!session) throw new Error(`No such checkout.session: ${id}`);
        const intent = session.payment_intent
          ? { id: session.payment_intent, payment_method: { card: { brand: "visa", last4: "4242" } } }
          : null;
        return { ...session, payment_intent: intent } as unknown as Stripe.Checkout.Session;
      },
      expire: async (id: string) => {
        this.calls.push({ method: "sessions.expire", params: { id } });
        const session = this.sessions.get(id)!;
        session.status = "expired";
        return session as unknown as Stripe.Checkout.Session;
      },
    },
  };

  refunds = {
    create: async (params: Stripe.RefundCreateParams, options?: Stripe.RequestOptions) => {
      this.calls.push({ method: "refunds.create", params, options });
      return { id: `re_test_${++this.serial}` } as Stripe.Refund;
    },
  };

  webhooks = signer.webhooks;

  /** The guest pays on Stripe's page. */
  pay(id: string): FakeSession {
    const session = this.sessions.get(id)!;
    Object.assign(session, { status: "complete", payment_status: "paid", payment_intent: `pi_test_${id}` });
    return session;
  }

  /** A signed webhook delivery, as Stripe would send it. */
  delivery(type: string, session: FakeSession, eventId = `evt_${++this.serial}`) {
    const payload = JSON.stringify({ id: eventId, object: "event", type, data: { object: session } });
    const signature = signer.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
    return { payload, signature };
  }
}
