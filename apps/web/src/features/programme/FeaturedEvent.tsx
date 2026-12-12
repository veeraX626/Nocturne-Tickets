import { ArrowDownIcon, MapPinIcon } from "@phosphor-icons/react";
import clsx from "clsx";
import type { CSSProperties } from "react";

import { countdown, useTicker } from "@/lib/countdown";
import { formatWhen } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import type { EventItem } from "@/lib/types";
import { buttonBase, buttonStyles } from "@/ui/buttonStyles";
import { CategoryChip } from "@/ui/CategoryChip";
import { CoverImage } from "@/ui/CoverImage";

import { SeatMeter } from "./SeatMeter";

const pad = (n: number) => String(n).padStart(2, "0");

function Clock({ startsAt }: { startsAt: string }) {
  const now = useTicker(1000);
  const left = countdown(new Date(startsAt), now);
  const parts: [string, number][] = [
    ["days", left.days],
    ["hrs", left.hours],
    ["min", left.minutes],
    ["sec", left.seconds],
  ];
  return (
    <div>
      <p className="text-sm text-haze">Doors in</p>
      <p className="mt-1 flex items-start gap-1.5" role="timer" aria-label={`${left.days} days, ${left.hours} hours and ${left.minutes} minutes to go`}>
        {parts.map(([unit, value], i) => (
          <span key={unit} className="flex items-start gap-1.5">
            {i > 0 && (
              <span aria-hidden className="display pt-0.5 text-3xl text-cream/35">
                :
              </span>
            )}
            <span className="flex flex-col items-center">
              <span className="relative block h-11 overflow-hidden">
                <span key={value} className={clsx("tabular block text-4xl font-semibold leading-[2.75rem] tracking-tight", unit === "sec" && "tick text-footlight")}>
                  {unit === "days" ? value : pad(value)}
                </span>
              </span>
              <span className="text-xs text-haze">{unit}</span>
            </span>
          </span>
        ))}
      </p>
    </div>
  );
}

/**
 * The next event you can still book, shown full width under the house lights.
 * It is the event's only place on the page, so it carries the same Book action
 * as a card.
 */
export function FeaturedEvent({ event, now, count, onBook }: { event: EventItem; now: Date; count: number; onBook(event: EventItem): void }) {
  return (
    <section aria-labelledby="whats-on" className="relative isolate flex min-h-[min(100svh,56rem)] flex-col overflow-hidden">
      <div className="absolute inset-0 -z-10">
        <CoverImage event={event} eager sizes="100vw" className="lights-down" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-velvet via-velvet/45 to-velvet/30" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-velvet/90 via-velvet/30 to-transparent" />
      </div>

      <div className="page rise pt-28 sm:pt-32">
        <h1 id="whats-on" className="display text-4xl sm:text-5xl">
          What's on
        </h1>
        <p className="mt-2 text-haze">{count === 1 ? "1 event" : `${count} events`}, soonest first.</p>
      </div>

      <article aria-label={event.name} className="page mt-auto pt-16 pb-10 sm:pb-14">
        <div className="grid items-end gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="rise" style={{ "--delay": "150ms" } as CSSProperties}>
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded-full bg-footlight px-3 py-1 text-sm font-semibold text-on-footlight">Next up</span>
              <CategoryChip category={event.category} />
            </div>
            <h2 className="display mt-5 max-w-[14ch] text-5xl leading-[0.98] sm:text-7xl xl:text-8xl">{event.name}</h2>
            <p className="mt-5 text-lg text-cream/90">{formatWhen(event.starts_at)}</p>
            <p className="mt-1 flex items-start gap-2 text-haze">
              <MapPinIcon className="mt-1 size-4 shrink-0" aria-hidden />
              {event.venue}
            </p>
            {event.description && <p className="mt-4 max-w-[56ch] text-cream/80">{event.description}</p>}
          </div>

          <div className="rise rounded-3xl border border-cream/12 bg-velvet/60 p-6 backdrop-blur-xl" style={{ "--delay": "300ms" } as CSSProperties}>
            <Clock startsAt={event.starts_at} />
            <div className="mt-6 flex items-end justify-between gap-4 border-t border-seam pt-5">
              <div>
                <p className="text-sm text-haze">Per ticket</p>
                <p className="tabular text-3xl font-semibold">{formatRupees(event.price)}</p>
              </div>
              <SeatMeter event={event} started={new Date(event.starts_at) <= now} className="max-w-36" />
            </div>
            <button
              type="button"
              aria-label={`Book ${event.name}`}
              onClick={() => onBook(event)}
              className={clsx(buttonBase, buttonStyles.primary, "mt-6 min-h-13 w-full text-lg")}
            >
              Book seats
            </button>
          </div>
        </div>

        <a href="#programme" className="mt-10 hidden items-center gap-2 text-sm text-haze hover:text-cream sm:inline-flex">
          <ArrowDownIcon className="size-4" aria-hidden />
          The rest of the programme
        </a>
      </article>
    </section>
  );
}
