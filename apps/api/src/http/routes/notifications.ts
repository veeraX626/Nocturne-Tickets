import { Router } from "express";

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

  router.post("/read-all", async (_request, response) => {
    await notifications.markAllRead(currentUser(response));
    response.json({ unread: 0 });
  });

  router.post("/:id/read", async (request, response) => {
    const id = parseId(request.params.id);
    if (id === undefined) throw problems.notFound(`There is no notification with id ${request.params.id}.`);
    response.json(presentNotification(await notifications.markRead(currentUser(response), id)));
  });

  return router;
}
