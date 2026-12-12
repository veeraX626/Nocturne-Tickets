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

export interface Booking {
  id: number;
  reference: string;
  tickets: number;
  unit_price: number;
  total_price: number;
  status: "confirmed" | "cancelled";
  booked_at: string;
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
