import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useLocation, useSearch } from "wouter";

import { BookingSheet, RESUME_KEY } from "@/features/booking/BookingSheet";
import { useAccount } from "@/features/session/store";
import { availability } from "@/features/booking/rules";
import { api } from "@/lib/api";
import type { EventItem } from "@/lib/types";
import { useNowUntilNext } from "@/lib/useNow";
import { ErrorPanel, LoadingRows } from "@/ui/States";

import { EventCard } from "./EventCard";
import { FeaturedEvent } from "./FeaturedEvent";
import { FilterBar } from "./FilterBar";
import { isEmpty, parseFilters, serializeFilters, toSearchQuery, type Filters } from "./filters";
import { groupByMonth } from "./timeline";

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

  // Back from signing in to book: reopen the event the guest picked.
  const account = useAccount();
  const [resumeId, setResumeId] = useState(() => (account ? sessionStorage.getItem(RESUME_KEY) : null));
  const open = booking ?? (resumeId ? events.find((e) => String(e.id) === resumeId) : undefined) ?? null;
  const closeSheet = () => {
    sessionStorage.removeItem(RESUME_KEY);
    setResumeId(null);
    setBooking(null);
  };
  const now = useNowUntilNext(events.map((e) => new Date(e.starts_at).getTime()));
  // Unfiltered, the next event you can still book leads the page.
  const featured = filtered ? undefined : events.find((e) => availability(e, now).state === "open");
  const months = groupByMonth(
    events.filter((e) => e !== featured),
    { now },
  );

  const apply = (next: Filters) => {
    const query = serializeFilters(next);
    navigate(query ? `/?${query}` : "/");
  };

  return (
    <>
      {featured ? (
        <FeaturedEvent event={featured} now={now} count={events.length} onBook={setBooking} />
      ) : (
        <header className="page pt-28 sm:pt-32">
          <h1 className="display text-5xl sm:text-7xl">What's on</h1>
          <p className="mt-3 text-lg text-haze">
            {filtered ? "Events matching your search, soonest first." : "Concerts, talks, matches and plays, soonest first."}
          </p>
        </header>
      )}

      <div id="programme" className="page scroll-mt-20">
        <div className="mt-10">
          <FilterBar key={search} applied={filters} onApply={apply} />
        </div>

        <section aria-label="Programme" aria-busy={programme.isFetching} className="mt-14">
          {programme.isPending ? (
            <LoadingRows />
          ) : programme.isError ? (
            <ErrorPanel error={programme.error} onRetry={() => programme.refetch()} />
          ) : events.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-seam px-6 py-16 text-center">
              <p className="display text-3xl">{filtered ? "No events match these filters." : "Nothing is scheduled yet."}</p>
              <p className="mt-3 text-haze">
                {filtered ? "Try another category, a wider date range or a higher price." : "New events appear here as soon as the box office adds them."}
              </p>
            </div>
          ) : (
            <ol className="space-y-16">
              {months.map((month) => (
                <li key={month.key}>
                  <h2 className="flex items-baseline justify-between gap-4 border-b border-seam pb-4">
                    <span className="display text-4xl sm:text-5xl">{month.label}</span>
                    <span className="text-sm text-haze">{month.entries.length === 1 ? "1 event" : `${month.entries.length} events`}</span>
                  </h2>
                  <div className="mt-8 grid gap-x-6 gap-y-12 sm:grid-cols-2 xl:grid-cols-3">
                    {month.entries.map(({ event, day }) => (
                      <EventCard key={event.id} event={event} day={day} now={now} onBook={setBooking} />
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>

        <footer className="mt-24 border-t border-seam py-8 text-sm text-haze">
          Photographs from Wikimedia Commons, used under CC BY, CC BY-SA and CC0 licences.{" "}
          <a href="/covers/credits.html" className="underline decoration-seam underline-offset-4 hover:text-cream hover:decoration-cream">
            Photo credits
          </a>
        </footer>
      </div>

      {open && <BookingSheet event={open} onClose={closeSheet} />}
    </>
  );
}
