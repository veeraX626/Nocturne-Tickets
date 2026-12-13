export const NOTIFICATION_KINDS = [
  "welcome",
  "booking_confirmed",
  "hold_expired",
  "booking_cancelled",
  "refund_issued",
  "event_withdrawn",
  "payment_failed",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** Something a guest should know about, shown in the app. */
export interface Notification {
  id: number;
  userId: number;
  kind: NotificationKind;
  title: string;
  body: string;
  bookingId: number | null;
  link: string | null;
  createdAt: Date;
  readAt: Date | null;
}

export interface NewNotification {
  userId: number;
  kind: NotificationKind;
  title: string;
  body: string;
  bookingId: number | null;
  link: string | null;
  dedupeKey: string;
  at: Date;
}

export type EmailStatus = "queued" | "sending" | "sent" | "failed";

/** An email waiting in (or gone through) the outbox. */
export interface OutboxEmail {
  id: number;
  userId: number | null;
  kind: string;
  toAddress: string;
  toName: string;
  subject: string;
  textBody: string;
  htmlBody: string;
  status: EmailStatus;
  attempts: number;
  nextAttemptAt: Date;
  lastError: string | null;
  messageId: string | null;
  createdAt: Date;
  sentAt: Date | null;
}

export interface NewEmail {
  userId: number | null;
  kind: string;
  toAddress: string;
  toName: string;
  subject: string;
  textBody: string;
  htmlBody: string;
  dedupeKey: string;
  at: Date;
}
