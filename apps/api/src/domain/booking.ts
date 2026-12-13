import { randomInt } from "node:crypto";

import { hasStarted, type Event } from "./event.js";
import type { Payment } from "./payment.js";
import type { User } from "./user.js";

/** pending: seats held while the guest pays. expired: the hold ran out unpaid. */
export type BookingStatus = "pending" | "confirmed" | "cancelled" | "expired";
export const BOOKING_STATUSES: readonly BookingStatus[] = ["pending", "confirmed", "cancelled", "expired"];

export interface Booking {
  id: number;
  reference: string;
  userId: number;
  eventId: number;
  tickets: number;
  unitPricePaise: number;
  totalPricePaise: number;
  status: BookingStatus;
  bookedAt: Date;
  holdExpiresAt: Date | null;
  confirmedAt: Date | null;
  cancelledAt: Date | null;
  expiredAt: Date | null;
}

/** A booking together with its event (withdrawn or not) and its payment, if it has one. */
export interface BookingWithEvent extends Booking {
  event: Event;
  payment: Payment | null;
}

/** A booking as the box office sees it: with the guest who made it. */
export interface GuestBooking extends BookingWithEvent {
  guest: Pick<User, "id" | "fullName" | "email">;
}

export interface NewBooking {
  reference: string;
  userId: number;
  eventId: number;
  tickets: number;
  unitPricePaise: number;
  status: "pending" | "confirmed";
  bookedAt: Date;
  holdExpiresAt: Date | null;
}

export interface BookingCriteria {
  eventId?: number | undefined;
  status?: BookingStatus | undefined;
  q?: string | undefined;
  limit: number;
  offset: number;
}

// No 0/O or 1/I: references get read out over the phone and at the door.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** A fresh reference such as K7QF-2MXD (32^8, about a trillion possibilities). */
export function newReference(): string {
  const chars = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]);
  return `${chars.slice(0, 4).join("")}-${chars.slice(4).join("")}`;
}

/** A hold whose time is up counts as expired at once, even before the sweeper records it. */
export function effectiveStatus(booking: Booking, now: Date): BookingStatus {
  if (booking.status === "pending" && booking.holdExpiresAt && booking.holdExpiresAt.getTime() <= now.getTime()) {
    return "expired";
  }
  return booking.status;
}

/** Whether the booker may still cancel: it is held or confirmed and its event has not started or been withdrawn. */
export function isCancellable(booking: BookingWithEvent, now: Date): boolean {
  const status = effectiveStatus(booking, now);
  return (status === "pending" || status === "confirmed") && booking.event.withdrawnAt === null && !hasStarted(booking.event, now);
}
