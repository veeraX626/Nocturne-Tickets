import { Router } from "express";

import type { Clock } from "../../domain/clock.js";
import { problems } from "../../domain/errors.js";
import type { EmailOutboxRepository } from "../../repositories/ports.js";
import { validate } from "../../validators/common.js";
import { parseId } from "../../validators/events.js";
import { outboxCriteriaSchema } from "../../validators/notifications.js";
import { presentEmail, presentEmailSummary } from "../presenters.js";

function emailId(raw: unknown): number {
  const id = parseId(raw);
  if (id === undefined) throw problems.notFound(`There is no email with id ${String(raw)}.`);
  return id;
}

/** /api/emails: the box office's view of the outbox. Mounted behind authenticate() and authorize("admin"). */
export function emailRoutes(outbox: EmailOutboxRepository, clock: Clock): Router {
  const router = Router();

  router.get("/", async (request, response) => {
    const criteria = validate(outboxCriteriaSchema, request.query);
    const { items, total } = await outbox.list(criteria);
    response.json({ items: items.map(presentEmailSummary), total, limit: criteria.limit, offset: criteria.offset });
  });

  router.get("/:id", async (request, response) => {
    const id = emailId(request.params.id);
    const email = await outbox.findById(id);
    if (!email) throw problems.notFound(`There is no email with id ${id}.`);
    response.json(presentEmail(email));
  });

  router.post("/:id/retry", async (request, response) => {
    const id = emailId(request.params.id);
    const requeued = await outbox.requeue(id, clock.now());
    if (requeued) return void response.json(presentEmailSummary(requeued));
    const email = await outbox.findById(id);
    if (!email) throw problems.notFound(`There is no email with id ${id}.`);
    throw problems.conflict("email-not-failed", `Email ${id} is ${email.status}; only failed emails can be sent again.`);
  });

  return router;
}
