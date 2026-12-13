/**
 * Records what a guest should hear about: an in-app notification and an
 * email in the outbox, both inside the caller's transaction. If the change
 * rolls back, so does the news; a worker sends the email after commit.
 * Each fact has a dedupe key, so running a code path twice notifies once.
 */
import type { BookingWithEvent } from "../domain/booking.js";
import type { NotificationKind } from "../domain/notification.js";
import type { User } from "../domain/user.js";
import type { Repositories } from "../repositories/ports.js";
import { compose, type BookingFacts, type Message, type TemplateSettings } from "./templates.js";

type BookingKind = Exclude<NotificationKind, "welcome">;

export class Notifier {
  constructor(private readonly settings: TemplateSettings) {}

  async welcome(repos: Repositories, user: User, at: Date): Promise<void> {
    const message = compose("welcome", { guestName: user.fullName }, this.settings);
    await this.record(repos, user, "welcome", message, { dedupeKey: `welcome:${user.id}`, bookingId: null, link: "/", at });
  }

  bookingConfirmed(repos: Repositories, bookingId: number, at: Date): Promise<void> {
    return this.aboutBooking(repos, "booking_confirmed", bookingId, at);
  }

  holdExpired(repos: Repositories, bookingId: number, at: Date): Promise<void> {
    return this.aboutBooking(repos, "hold_expired", bookingId, at);
  }

  bookingCancelled(repos: Repositories, bookingId: number, at: Date): Promise<void> {
    return this.aboutBooking(repos, "booking_cancelled", bookingId, at);
  }

  eventWithdrawn(repos: Repositories, bookingId: number, at: Date): Promise<void> {
    return this.aboutBooking(repos, "event_withdrawn", bookingId, at);
  }

  /** One failed attempt at the gateway; keyed by the gateway's payment id, so a redelivered webhook notifies once. */
  paymentFailed(repos: Repositories, bookingId: number, attemptRef: string, at: Date): Promise<void> {
    return this.aboutBooking(repos, "payment_failed", bookingId, at, attemptRef);
  }

  /** A refund went through; keyed by payment, since a payment is refunded once. */
  refundIssued(repos: Repositories, bookingId: number, at: Date): Promise<void> {
    return this.aboutBooking(repos, "refund_issued", bookingId, at);
  }

  private async aboutBooking(repos: Repositories, kind: BookingKind, bookingId: number, at: Date, attemptRef?: string): Promise<void> {
    const booking = await repos.bookings.findWithEvent(bookingId);
    const user = booking && (await repos.users.findById(booking.userId));
    if (!booking || !user) return;
    const message = compose(kind, factsOf(booking, user), this.settings);
    const subject =
      kind === "refund_issued" ? `payment:${booking.payment?.id ?? booking.id}`
      : kind === "payment_failed" ? `attempt:${attemptRef ?? booking.id}`
      : `booking:${booking.id}`;
    await this.record(repos, user, kind, message, { dedupeKey: `${kind}:${subject}`, bookingId: booking.id, link: "/tickets", at });
  }

  private async record(
    repos: Repositories,
    user: User,
    kind: NotificationKind,
    message: Message,
    meta: { dedupeKey: string; bookingId: number | null; link: string; at: Date },
  ): Promise<void> {
    await repos.notifications.insert({
      userId: user.id,
      kind,
      title: message.inApp.title,
      body: message.inApp.body,
      bookingId: meta.bookingId,
      link: meta.link,
      dedupeKey: meta.dedupeKey,
      at: meta.at,
    });
    await repos.emails.enqueue({
      userId: user.id,
      kind,
      toAddress: user.email,
      toName: user.fullName,
      subject: message.email.subject,
      textBody: message.email.text,
      htmlBody: message.email.html,
      dedupeKey: meta.dedupeKey,
      at: meta.at,
    });
  }
}

function factsOf(booking: BookingWithEvent, user: User): BookingFacts {
  const payment = booking.payment;
  const charged = payment && ["succeeded", "refund_pending", "refunded"].includes(payment.status);
  return {
    guestName: user.fullName,
    reference: booking.reference,
    eventName: booking.event.name,
    venue: booking.event.venue,
    startsAt: booking.event.startsAt,
    tickets: booking.tickets,
    totalPaise: booking.totalPricePaise,
    card: charged && payment.cardLast4 ? { brand: payment.cardBrand, last4: payment.cardLast4 } : null,
    refundedPaise: payment?.refundedPaise ?? 0,
    refundPending: payment?.status === "refund_pending",
  };
}
