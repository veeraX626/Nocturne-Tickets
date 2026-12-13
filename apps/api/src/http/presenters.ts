/**
 * Domain objects as they appear on the wire: snake_case JSON, rupees as
 * numbers, instants as ISO-8601 strings. The only place that shape is decided.
 */
import { effectiveStatus, isCancellable, type BookingWithEvent, type GuestBooking } from "../domain/booking.js";
import type { Event } from "../domain/event.js";
import type { Notification, OutboxEmail } from "../domain/notification.js";
import type { Payment } from "../domain/payment.js";
import type { Ticket } from "../domain/ticket.js";
import { toRupees } from "../domain/money.js";
import { isAdmin, type User } from "../domain/user.js";
import type { SignedIn } from "../services/auth-service.js";

export const presentUser = (user: User) => ({
  id: user.id,
  full_name: user.fullName,
  email: user.email,
  is_admin: isAdmin(user),
});

export const presentSession = (session: SignedIn) => ({
  access_token: session.token,
  token_type: "bearer" as const,
  expires_in: session.expiresIn,
  user: presentUser(session.user),
});

export const presentEvent = (event: Event) => ({
  id: event.id,
  code: event.code,
  name: event.name,
  venue: event.venue,
  category: event.category,
  description: event.description,
  starts_at: event.startsAt.toISOString(),
  price: toRupees(event.pricePaise),
  seats_available: event.seatsAvailable,
  capacity: event.capacity,
});

export const SANDBOX_OTP_HINT = "Enter the one-time password your bank sent you. In the sandbox it is 123456.";

export const presentPayment = (payment: Payment) => ({
  id: payment.id,
  status: payment.status,
  gateway: payment.gateway,
  gateway_ref: payment.gatewayRef,
  amount: toRupees(payment.amountPaise),
  currency: payment.currency,
  checkout_url: payment.checkoutUrl,
  card_brand: payment.cardBrand,
  card_last4: payment.cardLast4,
  failure_message: payment.failureMessage,
  refunded_amount: toRupees(payment.refundedPaise),
  next_action: payment.status === "requires_action" ? { type: "otp" as const, message: SANDBOX_OTP_HINT } : null,
});

export const presentBooking = (booking: BookingWithEvent, now: Date) => ({
  id: booking.id,
  reference: booking.reference,
  tickets: booking.tickets,
  unit_price: toRupees(booking.unitPricePaise),
  total_price: toRupees(booking.totalPricePaise),
  status: effectiveStatus(booking, now),
  booked_at: booking.bookedAt.toISOString(),
  hold_expires_at: booking.status === "pending" ? (booking.holdExpiresAt?.toISOString() ?? null) : null,
  cancelled_at: booking.cancelledAt?.toISOString() ?? null,
  cancellable: isCancellable(booking, now),
  event: {
    id: booking.event.id,
    code: booking.event.code,
    name: booking.event.name,
    venue: booking.event.venue,
    category: booking.event.category,
    starts_at: booking.event.startsAt.toISOString(),
    withdrawn: booking.event.withdrawnAt !== null,
  },
  payment: booking.payment ? presentPayment(booking.payment) : null,
});

/** One seat's pass. The qr_token is what the QR image encodes; only the booker receives it. */
export const presentTicket = (ticket: Ticket, seats: number) => ({
  id: ticket.id,
  seat_number: ticket.seatNumber,
  seats,
  ticket_code: ticket.ticketCode,
  qr_token: ticket.qrToken,
  status: ticket.status,
  checked_in_at: ticket.checkedInAt?.toISOString() ?? null,
});

export const presentGuestBooking = (booking: GuestBooking, now: Date) => ({
  ...presentBooking(booking, now),
  guest: { id: booking.guest.id, full_name: booking.guest.fullName, email: booking.guest.email },
});

export const presentNotification = (note: Notification) => ({
  id: note.id,
  kind: note.kind,
  title: note.title,
  body: note.body,
  booking_id: note.bookingId,
  link: note.link,
  read_at: note.readAt?.toISOString() ?? null,
  created_at: note.createdAt.toISOString(),
});

/** An outbox email as the box office lists it (bodies left out). */
export const presentEmailSummary = (email: OutboxEmail) => ({
  id: email.id,
  kind: email.kind,
  to_address: email.toAddress,
  to_name: email.toName,
  subject: email.subject,
  status: email.status,
  attempts: email.attempts,
  next_attempt_at: email.nextAttemptAt.toISOString(),
  last_error: email.lastError,
  message_id: email.messageId,
  created_at: email.createdAt.toISOString(),
  sent_at: email.sentAt?.toISOString() ?? null,
});

export const presentEmail = (email: OutboxEmail) => ({
  ...presentEmailSummary(email),
  text_body: email.textBody,
  html_body: email.htmlBody,
});
