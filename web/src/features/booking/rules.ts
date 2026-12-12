import type { EventItem } from "@/lib/types";

export type Availability =
  | { state: "open"; seatsLeft: number }
  | { state: "sold-out" }
  | { state: "started" };

/** Whether an event can be booked right now. A started event is "started" even if sold out. */
export function availability(event: EventItem, now: Date = new Date()): Availability {
  if (new Date(event.starts_at).getTime() <= now.getTime()) return { state: "started" };
  if (event.seats_available <= 0) return { state: "sold-out" };
  return { state: "open", seatsLeft: event.seats_available };
}

export type SeatTone = "plenty" | "few" | "none";

/** "few" once ten or fewer seats, or under a tenth of the room, are left. */
export function seatTone(event: EventItem): SeatTone {
  if (event.seats_available <= 0) return "none";
  if (event.seats_available <= 10 || event.seats_available < event.capacity / 10) return "few";
  return "plenty";
}

/** One booking can hold at most this many tickets; larger groups book twice. */
export const MAX_PER_BOOKING = 20;

/** Keep a ticket count inside what the − / + stepper allows: 1 to min(seats left, 20). */
export function clampTickets(wanted: number, seatsLeft: number): number {
  const ceiling = Math.max(1, Math.min(seatsLeft, MAX_PER_BOOKING));
  return Math.min(ceiling, Math.max(1, Math.floor(wanted)));
}
