import { useSession } from "@/features/session/store";

import { createHttp } from "./http";
import type { Booking, BookingPage, EventDraft, EventItem, SessionPayload } from "./types";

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

  book: (eventId: number, tickets: number) => http.post<Booking>(`/events/${eventId}/book`, { tickets }),
  myBookings: () => http.get<Booking[]>("/bookings/me"),
  cancel: (bookingId: number) => http.post<Booking>(`/bookings/${bookingId}/cancel`),
  /** Admins: every booking, filtered and paged. */
  bookingOverview: (query: URLSearchParams) => http.get<BookingPage>("/bookings", query),
};
