import { useSession } from "@/features/session/store";

import { createHttp } from "./http";
import type { Booking, BookingPage, CardDetails, EventDraft, EventItem, SessionPayload } from "./types";

/**
 * A fresh key per attempt. If the network drops after the server acted, the
 * API replays its first answer to a retry with the same key instead of
 * holding seats or charging twice.
 */
export function idempotencyKey(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}
const once = (key: string) => ({ "Idempotency-Key": key });

const http = createHttp({
  token: () => useSession.getState().liveToken(),
  onExpired: () => useSession.getState().signOut(),
});

/** Every call the app makes to the Nocturne API, in one place. */
export const api = {
  signIn: (email: string, password: string) => http.post<SessionPayload>("/auth/login", { email, password }),
  join: (full_name: string, email: string, password: string) =>
    http.post<SessionPayload>("/auth/register", { full_name, email, password }),

  programme: () => http.get<EventItem[]>("/events"),
  everything: () => http.get<EventItem[]>("/events", new URLSearchParams({ include_past: "true" })),
  search: (query: URLSearchParams) => http.get<EventItem[]>("/events/search", query),
  schedule: (draft: EventDraft) => http.post<EventItem>("/events", draft),
  update: (id: number, draft: EventDraft) => http.put<EventItem>(`/events/${id}`, draft),
  remove: (id: number) => http.del(`/events/${id}`),
  addSeats: (id: number, seats: number) => http.post<EventItem>(`/events/${id}/add-seats`, { seats }),

  book: (eventId: number, tickets: number, key = idempotencyKey()) =>
    http.post<Booking>(`/events/${eventId}/book`, { tickets }, once(key)),
  payWithCard: (paymentId: number, card: CardDetails, key = idempotencyKey()) =>
    http.post<Booking>(`/payments/${paymentId}/confirm`, { card }, once(key)),
  answerChallenge: (paymentId: number, otp: string, key = idempotencyKey()) =>
    http.post<Booking>(`/payments/${paymentId}/confirm`, { otp }, once(key)),
  /** Ask the API to check with the gateway, e.g. on return from Stripe's page. */
  syncPayment: (paymentId: number) => http.post<Booking>(`/payments/${paymentId}/sync`),
  myBookings: () => http.get<Booking[]>("/bookings/me"),
  cancel: (bookingId: number) => http.post<Booking>(`/bookings/${bookingId}/cancel`),
  /** Admins: every booking, filtered and paged. */
  bookingOverview: (query: URLSearchParams) => http.get<BookingPage>("/bookings", query),
};
