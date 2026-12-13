/** Shapes the Nocturne API sends and receives (snake_case, as on the wire). */

export const CATEGORIES = ["concert", "conference", "sports", "theatre", "workshop", "festival"] as const;
export type Category = (typeof CATEGORIES)[number];

export interface Account {
  id: number;
  full_name: string;
  email: string;
  is_admin: boolean;
}

export interface SessionPayload {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: Account;
}

export interface EventItem {
  id: number;
  code: string;
  name: string;
  venue: string;
  category: Category;
  description: string;
  starts_at: string;
  price: number;
  seats_available: number;
  capacity: number;
}

/** What an admin sends to create or replace an event. */
export interface EventDraft {
  code: string;
  name: string;
  venue: string;
  category: Category;
  description: string;
  starts_at: string;
  price: number;
  seats_available: number;
}

/**
 * pending: seats held while the guest pays (until hold_expires_at).
 * expired: the hold ran out unpaid and the seats went back on sale.
 */
export type BookingStatus = "pending" | "confirmed" | "cancelled" | "expired";

export type PaymentStatus = "requires_payment" | "requires_action" | "succeeded" | "refund_pending" | "refunded" | "canceled";

export interface Payment {
  id: number;
  status: PaymentStatus;
  gateway: "sandbox" | "stripe" | "razorpay";
  gateway_ref: string | null;
  amount: number;
  currency: string;
  /** Stripe's hosted checkout page, when the API pays through Stripe. */
  checkout_url: string | null;
  card_brand: string | null;
  card_last4: string | null;
  failure_message: string | null;
  refunded_amount: number;
  /** Set when the bank wants a one-time password before it approves. */
  next_action: { type: "otp"; message: string } | null;
}

/** A card as typed into the checkout form. It goes straight to the API and is never stored here. */
export interface CardDetails {
  number: string;
  exp_month: number;
  exp_year: number;
  cvc: string;
  holder: string;
}

export interface Booking {
  id: number;
  reference: string;
  tickets: number;
  unit_price: number;
  total_price: number;
  status: BookingStatus;
  booked_at: string;
  hold_expires_at: string | null;
  cancelled_at: string | null;
  cancellable: boolean;
  event: {
    id: number;
    code: string;
    name: string;
    venue: string;
    category: Category;
    starts_at: string;
    withdrawn: boolean;
  };
  payment: Payment | null;
  /** One pass per seat, once confirmed (on your own bookings only). */
  issued_tickets?: SeatPass[];
}

export type TicketStatus = "valid" | "checked_in" | "cancelled";

/** One seat's pass: its code and the signed token the QR image encodes. */
export interface SeatPass {
  id: number;
  seat_number: number;
  seats: number;
  ticket_code: string;
  qr_token: string;
  status: TicketStatus;
  checked_in_at: string | null;
}

/** What the API hands the browser to open Razorpay Checkout. The amount comes from the server. */
export interface CheckoutOrder {
  key_id: string;
  order_id: string;
  amount: number;
  amount_paise: number;
  currency: string;
  name: string;
  description: string;
  prefill: { name: string; email: string };
  booking: Booking;
}

/** What Razorpay Checkout returns on success; the API verifies the signature. */
export interface CheckoutProof {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export interface DoorCount {
  checked_in: number;
  admissible: number;
}

/** A ticket admitted at the door. */
export interface DoorAdmission {
  ticket: {
    ticket_code: string;
    status: TicketStatus;
    seat_number: number;
    seats: number;
    reference: string;
    guest_name: string;
    event: { id: number; code: string; name: string };
    checked_in_at: string | null;
  };
  count: DoorCount;
}

/** Who made a booking, as the box office sees it. */
export interface Guest {
  id: number;
  full_name: string;
  email: string;
}

export interface GuestBooking extends Booking {
  guest: Guest;
}

export interface BookingPage {
  items: GuestBooking[];
  total: number;
  limit: number;
  offset: number;
}

export type NotificationKind = "welcome" | "booking_confirmed" | "hold_expired" | "booking_cancelled" | "refund_issued" | "event_withdrawn" | "payment_failed";

/** Something that happened to one of your bookings (or your account). */
export interface NotificationItem {
  id: number;
  kind: NotificationKind;
  title: string;
  body: string;
  booking_id: number | null;
  /** Where in the app it points, e.g. /tickets. */
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export interface NotificationPage {
  items: NotificationItem[];
  unread: number;
}

export type EmailStatus = "queued" | "sending" | "sent" | "failed";

/** An email in the outbox, as the box office lists it. */
export interface OutboxEmail {
  id: number;
  kind: string;
  to_address: string;
  to_name: string;
  subject: string;
  status: EmailStatus;
  attempts: number;
  next_attempt_at: string;
  last_error: string | null;
  message_id: string | null;
  created_at: string;
  sent_at: string | null;
}

export interface OutboxEmailDetail extends OutboxEmail {
  text_body: string;
  html_body: string;
}

export interface EmailPage {
  items: OutboxEmail[];
  total: number;
  limit: number;
  offset: number;
}
