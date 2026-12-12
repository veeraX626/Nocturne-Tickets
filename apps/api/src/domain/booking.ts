import { randomInt } from "node:crypto";

import { hasStarted, type Event } from "./event.js";
import type { User } from "./user.js";

export type BookingStatus = "confirmed" | "cancelled";
export const BOOKING_STATUSES: readonly BookingStatus[] = ["confirmed", "cancelled"];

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
  cancelledAt: Date | null;
}

/** A booking together with the event it is for (withdrawn or not). */
export interface BookingWithEvent extends Booking {
  event: Event;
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
  status: BookingStatus;
  bookedAt: Date;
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

/** Whether the booker may still cancel: it is live and its event has not started or been withdrawn. */
export function isCancellable(booking: BookingWithEvent, now: Date): boolean {
  return booking.status === "confirmed" && booking.event.withdrawnAt === null && !hasStarted(booking.event, now);
}
