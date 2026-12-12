/** What the box office has narrowed its booking list down to. */
export interface BookingFilters {
  q: string;
  status: "" | "pending" | "confirmed" | "cancelled" | "expired";
  eventId: string;
}

export const NO_FILTERS: BookingFilters = { q: "", status: "", eventId: "" };
