/**
 * Domain objects as they appear on the wire: snake_case JSON, rupees as
 * numbers, instants as ISO-8601 strings. The only place that shape is decided.
 */
import { isCancellable, type BookingWithEvent, type GuestBooking } from "../domain/booking.js";
import type { Event } from "../domain/event.js";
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

export const presentBooking = (booking: BookingWithEvent, now: Date) => ({
  id: booking.id,
  reference: booking.reference,
  tickets: booking.tickets,
  unit_price: toRupees(booking.unitPricePaise),
  total_price: toRupees(booking.totalPricePaise),
  status: booking.status,
  booked_at: booking.bookedAt.toISOString(),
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
});

export const presentGuestBooking = (booking: GuestBooking, now: Date) => ({
  ...presentBooking(booking, now),
  guest: { id: booking.guest.id, full_name: booking.guest.fullName, email: booking.guest.email },
});
