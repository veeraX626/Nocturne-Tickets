import type { Booking, EventItem, NotificationItem, OutboxEmail, Payment } from "@/lib/types";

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
    hold_expires_at: null,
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
    payment: null,
    ...overrides,
  };
}

/** A payment for a booking. Defaults to one waiting for a card in the sandbox. */
export function aPayment(overrides: Partial<Payment> = {}): Payment {
  serial += 1;
  return {
    id: serial,
    status: "requires_payment",
    gateway: "sandbox",
    gateway_ref: `sbx_pi_${serial}`,
    amount: 2500,
    currency: "inr",
    checkout_url: null,
    card_brand: null,
    card_last4: null,
    failure_message: null,
    refunded_amount: 0,
    next_action: null,
    ...overrides,
  };
}

export function aNotification(overrides: Partial<NotificationItem> = {}): NotificationItem {
  serial += 1;
  return {
    id: serial,
    kind: "booking_confirmed",
    title: "Booking K7QF-2MXD confirmed",
    body: "2 tickets for Ragas After Midnight, Mon 15 Feb, 7:30 pm.",
    booking_id: 500,
    link: "/tickets",
    read_at: null,
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

export function anEmail(overrides: Partial<OutboxEmail & { text_body: string; html_body: string }> = {}) {
  serial += 1;
  return {
    id: serial,
    kind: "booking_confirmed",
    to_address: "mira@example.com",
    to_name: "Mira Kapoor",
    subject: "Your tickets for Ragas After Midnight · K7QF-2MXD",
    status: "sent" as OutboxEmail["status"],
    attempts: 1,
    next_attempt_at: new Date().toISOString(),
    last_error: null,
    message_id: `<m${serial}@nocturne.test>`,
    created_at: new Date().toISOString(),
    sent_at: new Date().toISOString(),
    text_body: "Hello Mira Kapoor,\n\nYour 2 tickets for Ragas After Midnight are confirmed.",
    html_body: "<!doctype html><html><body><h1>You're booked</h1></body></html>",
    ...overrides,
  };
}
