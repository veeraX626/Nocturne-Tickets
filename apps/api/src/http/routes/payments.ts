import { Router, type RequestHandler } from "express";

import type { Clock } from "../../domain/clock.js";
import { problems } from "../../domain/errors.js";
import { toRupees } from "../../domain/money.js";
import type { IdempotencyRepository } from "../../repositories/ports.js";
import type { PaymentService } from "../../services/payment-service.js";
import { validate } from "../../validators/common.js";
import { parseId } from "../../validators/events.js";
import { confirmSchema, orderSchema, verifySchema } from "../../validators/payments.js";
import { authorize, currentUser } from "../middleware/authenticate.js";
import { idempotent } from "../middleware/idempotency.js";
import { presentBooking } from "../presenters.js";

function paymentId(raw: unknown): number {
  const id = parseId(raw);
  if (id === undefined) throw problems.notFound(`There is no payment with id ${String(raw)}.`);
  return id;
}

/** /api/payments. Mounted behind authenticate(). */
export function paymentRoutes(payments: PaymentService, clock: Clock, keys: IdempotencyRepository): Router {
  const router = Router();

  // Razorpay: an order for a held booking, priced from the database...
  router.post("/orders", async (request, response) => {
    const { booking_id } = validate(orderSchema, request.body);
    const order = await payments.order(currentUser(response), booking_id);
    response.status(201).json({
      key_id: order.keyId,
      order_id: order.orderId,
      amount: toRupees(order.amountPaise),
      amount_paise: order.amountPaise,
      currency: order.currency.toUpperCase(),
      name: "Nocturne",
      description: `${order.booking.tickets} × ${order.booking.event.name}`,
      prefill: order.customer,
      booking: presentBooking(order.booking, clock.now()),
    });
  });

  // ...and the signed result Checkout hands back, verified before anything is confirmed.
  router.post("/verify", async (request, response) => {
    const booking = await payments.verify(currentUser(response), validate(verifySchema, request.body));
    response.json(presentBooking(booking, clock.now()));
  });

  router.post("/:id/confirm", idempotent(keys, clock), async (request, response) => {
    const input = validate(confirmSchema, request.body);
    const booking = await payments.confirm(currentUser(response), paymentId(request.params.id), input);
    response.json(presentBooking(booking, clock.now()));
  });

  router.post("/:id/sync", async (request, response) => {
    const booking = await payments.sync(currentUser(response), paymentId(request.params.id));
    response.json(presentBooking(booking, clock.now()));
  });

  router.get("/:id/ledger", authorize("admin"), async (request, response) => {
    const entries = await payments.ledger(paymentId(request.params.id));
    response.json(
      entries.map((entry) => ({
        id: entry.id,
        kind: entry.kind,
        amount: toRupees(entry.amountPaise),
        gateway_ref: entry.gatewayRef,
        detail: entry.detail,
        created_at: entry.createdAt.toISOString(),
      })),
    );
  });

  return router;
}

/**
 * POST /api/payments/webhooks/:gateway. No bearer token: the gateway proves
 * itself with a signature over the raw body, so this route reads raw bytes.
 */
export function webhookHandler(payments: PaymentService, fixedGateway?: string): RequestHandler {
  return async (request, response) => {
    const gateway = fixedGateway ?? request.params.gateway;
    if (gateway !== payments.gatewayName) {
      throw problems.notFound(`Webhooks for ${String(gateway)} are not enabled.`);
    }
    const raw = Buffer.isBuffer(request.body) ? request.body : Buffer.from("");
    const signature = request.get("x-razorpay-signature") ?? request.get("stripe-signature") ?? undefined;
    await payments.handleWebhook(raw, signature);
    response.json({ received: true });
  };
}
