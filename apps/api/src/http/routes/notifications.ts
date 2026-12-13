import { Router, type RequestHandler } from "express";

import { problems } from "../../domain/errors.js";
import type { NotificationService } from "../../services/notification-service.js";
import { validate } from "../../validators/common.js";
import { parseId } from "../../validators/events.js";
import { notificationPageSchema } from "../../validators/notifications.js";
import { currentUser } from "../middleware/authenticate.js";
import { presentNotification } from "../presenters.js";

/** /api/notifications. Mounted behind authenticate(). */
export function notificationRoutes(notifications: NotificationService): Router {
  const router = Router();

  router.get("/", async (request, response) => {
    const page = validate(notificationPageSchema, request.query);
    const { items, unread } = await notifications.inbox(currentUser(response), page);
    response.json({ items: items.map(presentNotification), unread });
  });

  router.get("/unread-count", async (_request, response) => {
    response.json({ unread: await notifications.unreadCount(currentUser(response)) });
  });

  // PATCH is the documented verb; POST stays for clients built before it.
  const readAll: RequestHandler = async (_request, response) => {
    await notifications.markAllRead(currentUser(response));
    response.json({ unread: 0 });
  };
  router.patch("/read-all", readAll);
  router.post("/read-all", readAll);

  // Someone else's notification answers 404, exactly like one that does not exist.
  const readOne: RequestHandler = async (request, response) => {
    const id = parseId(request.params.id);
    if (id === undefined) throw problems.notFound(`There is no notification with id ${String(request.params.id)}.`);
    response.json(presentNotification(await notifications.markRead(currentUser(response), id)));
  };
  router.patch("/:id/read", readOne);
  router.post("/:id/read", readOne);

  return router;
}
