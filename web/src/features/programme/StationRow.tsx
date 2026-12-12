import { MapPinIcon } from "@phosphor-icons/react";
import clsx from "clsx";

import { availability } from "@/features/booking/rules";
import { LINES } from "@/lib/categories";
import { formatTime } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import type { EventItem } from "@/lib/types";

import { SeatMeter } from "./SeatMeter";

interface Props {
  event: EventItem;
  now: Date;
  last: boolean;
  onBook(event: EventItem): void;
}

/** One event as a station on its category's line. */
export function StationRow({ event, now, last, onBook }: Props) {
  const line = LINES[event.category];
  const state = availability(event, now);

  return (
    <article aria-label={event.name} className="group relative grid grid-cols-[2.5rem_1fr] gap-x-3 sm:grid-cols-[3.5rem_1fr]">
      {/* The rail: a coloured segment with a station on it. */}
      <div aria-hidden className="relative flex justify-center">
        <span className={clsx("absolute top-0 w-1.5", last ? "h-7" : "bottom-0")} style={{ background: line.line }} />
        <span className="relative mt-5 size-5 rounded-full border-[5px] bg-card" style={{ borderColor: line.line }} />
      </div>

      <div className="grid gap-x-8 gap-y-4 border-b border-rule py-5 md:grid-cols-[1fr_14rem]">
        <div className="min-w-0">
          <p className="flex flex-wrap items-baseline gap-x-3 text-sm">
            <span className="tabular font-semibold">{formatTime(event.starts_at)}</span>
            <span className="font-semibold" style={{ color: line.ink }}>
              {line.label}
            </span>
          </p>
          <h3 className="semi-wide mt-1 text-xl font-bold sm:text-2xl">{event.name}</h3>
          <p className="mt-1.5 flex items-start gap-1.5 text-ink-soft">
            <MapPinIcon className="mt-1 size-4 shrink-0" aria-hidden />
            {event.venue}
          </p>
          {event.description && <p className="mt-2 line-clamp-2 max-w-[65ch] text-sm text-ink-soft">{event.description}</p>}
        </div>

        <div className="flex flex-col gap-3 md:items-end">
          <p className="wide tabular text-2xl font-bold">{formatRupees(event.price)}</p>
          <SeatMeter event={event} started={state.state === "started"} />
          {state.state === "open" ? (
            <button
              type="button"
              aria-label={`Book ${event.name}`}
              onClick={() => onBook(event)}
              className="min-h-11 w-full cursor-pointer rounded-full bg-night px-6 font-semibold text-moon transition-colors hover:bg-night-raised md:w-auto"
            >
              Book
            </button>
          ) : (
            <button
              type="button"
              disabled
              className="min-h-11 w-full cursor-not-allowed rounded-full border-2 border-dashed border-ink/25 px-6 font-semibold text-ink-soft md:w-auto"
            >
              {state.state === "sold-out" ? "Sold out" : "Started"}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
