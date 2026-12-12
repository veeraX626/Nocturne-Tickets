import type { Queryable } from "../../db/pool.js";
import type { NewEmail, NewNotification, Notification, NotificationKind } from "../../domain/notification.js";
import type { EmailOutboxRepository, NotificationRepository } from "../ports.js";

interface NotificationRow {
  id: number;
  user_id: number;
  kind: NotificationKind;
  title: string;
  body: string;
  booking_id: number | null;
  link: string | null;
  created_at: Date;
  read_at: Date | null;
}

const toNotification = (row: NotificationRow): Notification => ({
  id: row.id,
  userId: row.user_id,
  kind: row.kind,
  title: row.title,
  body: row.body,
  bookingId: row.booking_id,
  link: row.link,
  createdAt: row.created_at,
  readAt: row.read_at,
});

export class PgNotificationRepository implements NotificationRepository {
  constructor(private readonly db: Queryable) {}

  async insert(n: NewNotification): Promise<boolean> {
    const { rowCount } = await this.db.query(
      `INSERT INTO notifications (user_id, kind, title, body, booking_id, link, dedupe_key, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (dedupe_key) DO NOTHING`,
      [n.userId, n.kind, n.title, n.body, n.bookingId, n.link, n.dedupeKey, n.at],
    );
    return rowCount === 1;
  }

  async listForUser(userId: number, { limit, before }: { limit: number; before?: number | undefined }): Promise<Notification[]> {
    const { rows } = await this.db.query<NotificationRow>(
      `SELECT * FROM notifications
        WHERE user_id = $1 AND ($2::bigint IS NULL OR id < $2)
        ORDER BY id DESC
        LIMIT $3`,
      [userId, before ?? null, limit],
    );
    return rows.map(toNotification);
  }

  async unreadCount(userId: number): Promise<number> {
    const { rows } = await this.db.query<{ count: number }>(
      "SELECT count(*)::integer AS count FROM notifications WHERE user_id = $1 AND read_at IS NULL",
      [userId],
    );
    return rows[0]!.count;
  }

  async markRead(userId: number, id: number, at: Date): Promise<Notification | undefined> {
    const { rows } = await this.db.query<NotificationRow>(
      `UPDATE notifications SET read_at = COALESCE(read_at, $3)
        WHERE id = $2 AND user_id = $1
        RETURNING *`,
      [userId, id, at],
    );
    return rows[0] && toNotification(rows[0]);
  }

  async markAllRead(userId: number, at: Date): Promise<void> {
    await this.db.query("UPDATE notifications SET read_at = $2 WHERE user_id = $1 AND read_at IS NULL", [userId, at]);
  }
}

export class PgEmailOutboxRepository implements EmailOutboxRepository {
  constructor(private readonly db: Queryable) {}

  async enqueue(e: NewEmail): Promise<boolean> {
    const { rowCount } = await this.db.query(
      `INSERT INTO email_outbox
         (user_id, kind, to_address, to_name, subject, text_body, html_body, dedupe_key, next_attempt_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)
       ON CONFLICT (dedupe_key) DO NOTHING`,
      [e.userId, e.kind, e.toAddress, e.toName, e.subject, e.textBody, e.htmlBody, e.dedupeKey, e.at],
    );
    return rowCount === 1;
  }
}
