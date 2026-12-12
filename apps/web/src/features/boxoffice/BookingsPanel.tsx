import {
  CaretLeftIcon,
  CaretRightIcon,
  MagnifyingGlassIcon,
} from "@phosphor-icons/react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { useState, type FormEvent } from "react";

import { api } from "@/lib/api";
import { formatDay, formatTime } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import type { EventItem } from "@/lib/types";
import { Button } from "@/ui/Button";
import { control } from "@/ui/Field";
import { ErrorPanel, LoadingRows } from "@/ui/States";

import type { BookingFilters } from "./bookingFilters";

const STATUS_LABEL = {
  pending: "Awaiting payment",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  expired: "Expired",
} as const;

const PAGE_SIZE = 25;

function toQuery(filters: BookingFilters, offset: number) {
  const query = new URLSearchParams({
    limit: String(PAGE_SIZE),
    offset: String(offset),
  });
  if (filters.q.trim()) query.set("q", filters.q.trim());
  if (filters.status) query.set("status", filters.status);
  if (filters.eventId) query.set("event_id", filters.eventId);
  return query;
}

const plural = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

/** Every booking the house has taken, with who made it: the box office's view. */
export function BookingsPanel({
  events,
  filters,
  onFilters,
}: {
  events: EventItem[];
  filters: BookingFilters;
  onFilters(filters: BookingFilters): void;
}) {
  const [offset, setOffset] = useState(0);
  const [text, setText] = useState(filters.q);
  const bookings = useQuery({
    queryKey: ["boxoffice-bookings", filters, offset],
    queryFn: () => api.bookingOverview(toQuery(filters, offset)),
    placeholderData: keepPreviousData,
  });

  const refine = (change: Partial<BookingFilters>) => {
    setOffset(0);
    onFilters({ ...filters, ...change });
  };
  const search = (event: FormEvent) => {
    event.preventDefault();
    refine({ q: text });
  };

  const page = bookings.data;
  const first = page && page.total > 0 ? page.offset + 1 : 0;
  const last = page ? Math.min(page.offset + page.items.length, page.total) : 0;

  return (
    <div>
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr_1.2fr] lg:items-end">
        <form role="search" onSubmit={search} className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <label
              htmlFor="booking-q"
              className="mb-2 block text-sm font-medium text-cream/90"
            >
              Find a booking
            </label>
            <input
              id="booking-q"
              type="search"
              className={control}
              placeholder="Reference, name or email"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <Button
            type="submit"
            variant="quiet"
            className="min-h-[3.1rem] px-4"
            aria-label="Search bookings"
          >
            <MagnifyingGlassIcon className="size-5" aria-hidden />
          </Button>
        </form>
        <div>
          <label
            htmlFor="booking-status"
            className="mb-2 block text-sm font-medium text-cream/90"
          >
            Status
          </label>
          <select
            id="booking-status"
            className={clsx(control, "appearance-auto")}
            value={filters.status}
            onChange={(e) =>
              refine({ status: e.target.value as BookingFilters["status"] })
            }
          >
            <option value="">All</option>
            <option value="pending">Awaiting payment</option>
            <option value="confirmed">Confirmed</option>
            <option value="cancelled">Cancelled</option>
            <option value="expired">Expired</option>
          </select>
        </div>
        <div>
          <label
            htmlFor="booking-event"
            className="mb-2 block text-sm font-medium text-cream/90"
          >
            Event
          </label>
          <select
            id="booking-event"
            className={clsx(control, "appearance-auto")}
            value={filters.eventId}
            onChange={(e) => refine({ eventId: e.target.value })}
          >
            <option value="">All events</option>
            {events.map((event) => (
              <option key={event.id} value={String(event.id)}>
                {event.name} ({event.code})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="relative mt-6 min-w-0 overflow-x-auto rounded-3xl bg-stalls ring-1 ring-seam">
        {bookings.isPending ? (
          <div className="p-6">
            <LoadingRows />
          </div>
        ) : bookings.isError ? (
          <div className="p-6">
            <ErrorPanel
              error={bookings.error}
              onRetry={() => bookings.refetch()}
            />
          </div>
        ) : bookings.data.total === 0 ? (
          <p className="px-6 py-14 text-center text-haze">No bookings match.</p>
        ) : (
          <>
            <p
              className="border-b border-seam px-6 py-4 text-sm text-haze"
              aria-live="polite"
            >
              {plural(bookings.data.total, "booking", "bookings")}
            </p>
            <table
              className={clsx(
                "w-full min-w-[56rem] text-left",
                bookings.isPlaceholderData && "opacity-60",
              )}
            >
              <caption className="sr-only">Bookings, newest first</caption>
              <thead className="border-b border-seam text-sm text-haze">
                <tr>
                  <th scope="col" className="py-4 pr-4 pl-6 font-medium">
                    Reference
                  </th>
                  <th scope="col" className="px-4 font-medium">
                    Guest
                  </th>
                  <th scope="col" className="px-4 font-medium">
                    Event
                  </th>
                  <th scope="col" className="px-4 text-right font-medium">
                    Tickets
                  </th>
                  <th scope="col" className="px-4 text-right font-medium">
                    Total
                  </th>
                  <th scope="col" className="px-4 font-medium">
                    Booked
                  </th>
                  <th scope="col" className="px-4 pr-6 font-medium">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {bookings.data.items.map((booking) => {
                  const cancelled = booking.status === "cancelled" || booking.status === "expired";
                  return (
                    <tr
                      key={booking.id}
                      className={clsx(
                        "border-b border-seam last:border-0",
                        cancelled && "text-cream/55",
                      )}
                    >
                      <td className="tabular py-3 pr-4 pl-6 font-semibold tracking-[0.08em]">
                        {booking.reference}
                      </td>
                      <td className="px-4">
                        <p className="font-medium">{booking.guest.full_name}</p>
                        <p className="text-sm text-haze">
                          {booking.guest.email}
                        </p>
                      </td>
                      <td className="px-4">
                        <p className="font-medium">{booking.event.name}</p>
                        <p className="text-sm text-haze">
                          {formatDay(booking.event.starts_at)}
                        </p>
                      </td>
                      <td className="tabular px-4 text-right">
                        {booking.tickets}
                      </td>
                      <td className="tabular px-4 text-right">
                        {formatRupees(booking.total_price)}
                      </td>
                      <td className="px-4 text-sm whitespace-nowrap text-haze">
                        {formatDay(booking.booked_at)},{" "}
                        {formatTime(booking.booked_at)}
                      </td>
                      <td className="px-4 pr-6">
                        <span
                          className={clsx(
                            "rounded-full px-3 py-1 text-sm font-semibold",
                            cancelled
                              ? "bg-box text-haze"
                              : booking.status === "pending"
                                ? "bg-footlight text-[#24130A]"
                                : "bg-[#1f7a4d] text-cream",
                          )}
                        >
                          {STATUS_LABEL[booking.status]}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-seam px-6 py-3">
              <p className="tabular text-sm text-haze">
                Showing {first}–{last} of {bookings.data.total}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="quiet"
                  className="px-3"
                  aria-label="Previous page"
                  disabled={offset === 0}
                  onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                >
                  <CaretLeftIcon className="size-5" aria-hidden />
                </Button>
                <Button
                  variant="quiet"
                  className="px-3"
                  aria-label="Next page"
                  disabled={last >= bookings.data.total}
                  onClick={() => setOffset(offset + PAGE_SIZE)}
                >
                  <CaretRightIcon className="size-5" aria-hidden />
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
