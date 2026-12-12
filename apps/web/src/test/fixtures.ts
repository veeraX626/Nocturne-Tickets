import type { Booking, EventItem } from "@/lib/types";

let serial = 100;

/** An upcoming event, ten days out, with plenty of seats. Override what a test cares about. */
export function anEvent(overrides: Partial<EventItem> = {}): EventItem {
  serial += 1;
  return {
    id: serial,
    code: `EVT-${serial}`,
    name: "Ragas After Midnight",
    venue: "Tata Theatre, NCPA, Mumbai",
    category: "concert",
    description: "A late-night Hindustani classical set.",
    starts_at: new Date(Date.now() + 10 * 86_400_000).toISOString(),
    price: 1250,
    seats_available: 120,
    capacity: 320,
    ...overrides,
  };
}

export function aBooking(overrides: Partial<Booking> = {}): Booking {
  serial += 1;
  const event = anEvent();
  return {
    id: serial,
    reference: "K7QF-2MXD",
    tickets: 2,
    unit_price: event.price,
    total_price: event.price * 2,
    status: "confirmed",
    booked_at: new Date().toISOString(),
    cancelled_at: null,
    cancellable: true,
    event: {
      id: event.id,
      code: event.code,
      name: event.name,
      venue: event.venue,
      category: event.category,
      starts_at: event.starts_at,
      withdrawn: false,
    },
    ...overrides,
  };
}
