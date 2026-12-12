import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useLocation, useSearch } from "wouter";

import { BookingSheet } from "@/features/booking/BookingSheet";
import { api } from "@/lib/api";
import type { EventItem } from "@/lib/types";
import { useNowUntilNext } from "@/lib/useNow";
import { ErrorPanel, LoadingRows } from "@/ui/States";

import { FilterBar } from "./FilterBar";
import { isEmpty, parseFilters, serializeFilters, toSearchQuery, type Filters } from "./filters";
import { StationRow } from "./StationRow";
import { groupByDay } from "./timeline";

export function ProgrammePage() {
  const search = useSearch();
  const [, navigate] = useLocation();
  const filters = useMemo(() => parseFilters(search), [search]);
  const filtered = !isEmpty(filters);
  const [booking, setBooking] = useState<EventItem | null>(null);

  const programme = useQuery({
    queryKey: ["programme", serializeFilters(filters)],
    queryFn: () => (filtered ? api.search(toSearchQuery(filters)) : api.programme()),
  });

  const events = programme.data ?? [];
  const now = useNowUntilNext(events.map((e) => new Date(e.starts_at).getTime()));
  const days = groupByDay(events, { now });

  const apply = (next: Filters) => {
    const query = serializeFilters(next);
    navigate(query ? `/?${query}` : "/");
  };

  return (
    <>
      <header className="max-w-5xl">
        <h1 className="wide text-5xl font-extrabold sm:text-6xl lg:text-7xl">What's on</h1>
        <p className="mt-3 max-w-[52ch] text-lg text-ink-soft">
          Concerts, talks, matches and plays, soonest first. Pick a line, set a date or a budget, and book seats in two taps.
        </p>
      </header>

      <div className="max-w-5xl">
        <FilterBar key={search} applied={filters} onApply={apply} />

        <section aria-label="Programme" aria-busy={programme.isFetching} className="mt-10">
          {programme.isPending ? (
            <LoadingRows />
          ) : programme.isError ? (
            <ErrorPanel error={programme.error} onRetry={() => programme.refetch()} />
          ) : days.length === 0 ? (
            <div className="rounded-3xl border-2 border-dashed border-rule px-6 py-14 text-center">
              <p className="semi-wide text-xl font-bold">
                {filtered ? "No events match these filters." : "Nothing is scheduled yet."}
              </p>
              <p className="mt-2 text-ink-soft">
                {filtered ? "Try another line, a wider date range or a higher price." : "New events appear here as soon as the box office adds them."}
              </p>
            </div>
          ) : (
            <ol className="space-y-12">
              {days.map((day) => (
                <li key={day.key}>
                  <h2 className="grid grid-cols-[2.5rem_1fr] items-end gap-x-3 sm:grid-cols-[3.5rem_1fr]">
                    <span className="wide tabular text-center text-3xl leading-none font-extrabold sm:text-4xl">{day.dayOfMonth}</span>
                    <span className="flex flex-wrap items-baseline gap-x-3 pb-0.5">
                      <span className="semi-wide text-xl font-bold">{day.label}</span>
                      {day.label.length < 10 && <span className="text-ink-soft">{`${day.weekday} ${day.dayOfMonth} ${day.month}`}</span>}
                    </span>
                  </h2>
                  <div className="mt-2">
                    {day.events.map((event, i) => (
                      <StationRow key={event.id} event={event} now={now} last={i === day.events.length - 1} onBook={setBooking} />
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      {booking && <BookingSheet event={booking} onClose={() => setBooking(null)} />}
    </>
  );
}
