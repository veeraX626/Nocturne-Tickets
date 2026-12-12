import { Router, type RequestHandler } from "express";

import { problems } from "../../domain/errors.js";
import { isAdmin } from "../../domain/user.js";
import type { CatalogueService } from "../../services/catalogue-service.js";
import { validate } from "../../validators/common.js";
import { eventDraftSchema, parseId } from "../../validators/events.js";
import { searchSchema } from "../../validators/search.js";
import { authorize, currentUser } from "../middleware/authenticate.js";
import { presentEvent } from "../presenters.js";

export function eventId(raw: unknown): number {
  const id = parseId(raw);
  if (id === undefined) throw problems.notFound(`There is no event with id ${String(raw)}.`);
  return id;
}

/** /api/events: browse for everyone signed in, write for admins. Mounted behind authenticate(). */
export function eventRoutes(catalogue: CatalogueService, extra: (router: Router) => void = () => {}): Router {
  const router = Router();
  const admin: RequestHandler = authorize("admin");

  router.get("/", async (request, response) => {
    const includePast = request.query.include_past === "true" && isAdmin(currentUser(response));
    response.json((await catalogue.programme(includePast)).map(presentEvent));
  });

  // Declared before "/:id", so "search" is never read as an id.
  router.get("/search", async (request, response) => {
    response.json((await catalogue.search(validate(searchSchema, request.query))).map(presentEvent));
  });

  extra(router);

  router.post("/", admin, async (request, response) => {
    const event = await catalogue.schedule(validate(eventDraftSchema, request.body));
    response.status(201).location(`/api/events/${event.id}`).json(presentEvent(event));
  });

  router.get("/:id", async (request, response) => {
    response.json(presentEvent(await catalogue.get(eventId(request.params.id))));
  });

  router.put("/:id", admin, async (request, response) => {
    const id = eventId(request.params.id);
    const draft = validate(eventDraftSchema, request.body);
    response.json(presentEvent(await catalogue.replaceDetails(id, draft)));
  });

  router.delete("/:id", admin, async (request, response) => {
    await catalogue.withdraw(eventId(request.params.id));
    response.status(204).end();
  });

  return router;
}
