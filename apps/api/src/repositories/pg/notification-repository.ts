import type { Queryable } from "../../db/pool.js";
import type { EmailStatus, NewEmail, NewNotification, Notification, NotificationKind, OutboxEmail } from "../../domain/notification.js";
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

interface EmailRow {
  id: number;
  user_id: number | null;
  kind: string;
  to_address: string;
  to_name: string;
  subject: string;
  text_body: string;
  html_body: string;
  status: EmailStatus;
  attempts: number;
  next_attempt_at: Date;
  last_error: string | null;
  message_id: string | null;
  created_at: Date;
  sent_at: Date | null;
}

const toEmail = (row: EmailRow): OutboxEmail => ({
  id: row.id,
  userId: row.user_id,
  kind: row.kind,
  toAddress: row.to_address,
  toName: row.to_name,
  subject: row.subject,
  textBody: row.text_body,
  htmlBody: row.html_body,
  status: row.status,
  attempts: row.attempts,
  nextAttemptAt: row.next_attempt_at,
  lastError: row.last_error,
  messageId: row.message_id,
  createdAt: row.created_at,
  sentAt: row.sent_at,
});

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

  async claimDue(now: Date, leaseUntil: Date, limit: number): Promise<OutboxEmail[]> {
    const { rows } = await this.db.query<EmailRow>(
      `UPDATE email_outbox
          SET status = 'sending', attempts = attempts + 1, locked_until = $2
        WHERE id IN (
          SELECT id FROM email_outbox
           WHERE (status = 'queued' AND next_attempt_at <= $1)
              OR (status = 'sending' AND locked_until <= $1)
           ORDER BY next_attempt_at, id
           LIMIT $3
           FOR UPDATE SKIP LOCKED)
        RETURNING *`,
      [now, leaseUntil, limit],
    );
    return rows.map(toEmail).sort((a, b) => a.id - b.id);
  }

  async markSent(id: number, messageId: string, at: Date): Promise<void> {
    await this.db.query(
      `UPDATE email_outbox SET status = 'sent', message_id = $2, sent_at = $3, last_error = NULL, locked_until = NULL
        WHERE id = $1 AND status = 'sending'`,
      [id, messageId, at],
    );
  }

  async markRetry(id: number, error: string, nextAttemptAt: Date): Promise<void> {
    await this.db.query(
      `UPDATE email_outbox SET status = 'queued', last_error = $2, next_attempt_at = $3, locked_until = NULL
        WHERE id = $1 AND status = 'sending'`,
      [id, error, nextAttemptAt],
    );
  }

  async markFailed(id: number, error: string): Promise<void> {
    await this.db.query(
      "UPDATE email_outbox SET status = 'failed', last_error = $2, locked_until = NULL WHERE id = $1 AND status = 'sending'",
      [id, error],
    );
  }

  async findById(id: number): Promise<OutboxEmail | undefined> {
    const { rows } = await this.db.query<EmailRow>("SELECT * FROM email_outbox WHERE id = $1", [id]);
    return rows[0] && toEmail(rows[0]);
  }

  async list({ status, limit, offset }: { status?: EmailStatus | undefined; limit: number; offset: number }) {
    const { rows } = await this.db.query<EmailRow & { total: number }>(
      `SELECT *, count(*) OVER ()::integer AS total FROM email_outbox
        WHERE ($1::text IS NULL OR status = $1)
        ORDER BY id DESC
        LIMIT $2 OFFSET $3`,
      [status ?? null, limit, offset],
    );
    let total = rows[0]?.total;
    if (total === undefined) {
      const counted = await this.db.query<{ total: number }>(
        "SELECT count(*)::integer AS total FROM email_outbox WHERE ($1::text IS NULL OR status = $1)",
        [status ?? null],
      );
      total = counted.rows[0]!.total;
    }
    return { items: rows.map(toEmail), total };
  }

  async requeue(id: number, at: Date): Promise<OutboxEmail | undefined> {
    const { rows } = await this.db.query<EmailRow>(
      `UPDATE email_outbox
          SET status = 'queued', attempts = 0, last_error = NULL, next_attempt_at = $2, locked_until = NULL
        WHERE id = $1 AND status = 'failed'
        RETURNING *`,
      [id, at],
    );
    return rows[0] && toEmail(rows[0]);
  }
}
