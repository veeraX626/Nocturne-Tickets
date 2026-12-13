/** Reading and acknowledging one's own notifications. */
import type { Clock } from "../domain/clock.js";
import { problems } from "../domain/errors.js";
import type { Notification } from "../domain/notification.js";
import type { User } from "../domain/user.js";
import type { UnitOfWork } from "../repositories/ports.js";

export class NotificationService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async inbox(user: User, page: { limit: number; before?: number | undefined }): Promise<{ items: Notification[]; unread: number }> {
    const [items, unread] = await Promise.all([
      this.uow.repos.notifications.listForUser(user.id, page),
      this.uow.repos.notifications.unreadCount(user.id),
    ]);
    return { items, unread };
  }

  unreadCount(user: User): Promise<number> {
    return this.uow.repos.notifications.unreadCount(user.id);
  }

  /** Someone else's notification answers 404, like one that doesn't exist. */
  async markRead(user: User, id: number): Promise<Notification> {
    const note = await this.uow.repos.notifications.markRead(user.id, id, this.clock.now());
    if (!note) throw problems.notFound(`There is no notification with id ${id}.`);
    return note;
  }

  async markAllRead(user: User): Promise<void> {
    await this.uow.repos.notifications.markAllRead(user.id, this.clock.now());
  }
}
