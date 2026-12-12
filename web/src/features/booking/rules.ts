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

export const QUICK_PICKS = 8;

/** The one-tap ticket counts to offer: 1 up to eight, never more than the seats left. */
export function ticketChoices(seatsLeft: number): number[] {
  const top = Math.max(0, Math.min(QUICK_PICKS, seatsLeft));
  return Array.from({ length: top }, (_, i) => i + 1);
}
