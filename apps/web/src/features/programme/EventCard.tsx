import { MapPinIcon } from "@phosphor-icons/react";
import clsx from "clsx";

import { availability } from "@/features/booking/rules";
import { formatTime } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import type { EventItem } from "@/lib/types";
import { buttonBase, buttonStyles } from "@/ui/buttonStyles";
import { CategoryChip } from "@/ui/CategoryChip";
import { CoverImage } from "@/ui/CoverImage";

import { SeatMeter } from "./SeatMeter";
import type { Day } from "./timeline";

interface Props {
  event: EventItem;
  /** The day it falls on, for the date tile. */
  day: Day;
  now: Date;
  onBook(event: EventItem): void;
}

/** One event as a photograph-led card: what, when, where, how much, and Book. */
export function EventCard({ event, day, now, onBook }: Props) {
  const state = availability(event, now);
  const closed = state.state !== "open";

  return (
    <article aria-label={event.name} className="lift group flex flex-col rounded-3xl">
      <div className="photo-frame relative aspect-[16/10] rounded-2xl bg-stalls ring-1 ring-cream/8">
        <CoverImage event={event} className={clsx(closed && "brightness-[0.55] grayscale-[0.85]")} />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-velvet/85 via-velvet/10 to-transparent" />
        <CategoryChip category={event.category} className="absolute top-3 left-3" />
        <p className="absolute top-3 right-3 flex min-w-14 flex-col items-center rounded-xl bg-cream px-2 py-1.5 text-velvet shadow-lg">
          <span className="text-[0.7rem] leading-none font-semibold">{day.label === "Today" || day.label === "Tomorrow" ? day.label : day.weekday}</span>
          <span className="display tabular text-2xl leading-none">{day.dayOfMonth}</span>
          <span className="text-[0.7rem] leading-none">{day.month}</span>
        </p>
        <p className="tabular absolute bottom-3 left-4 text-2xl font-semibold tracking-tight text-cream drop-shadow">
          {formatTime(event.starts_at)}
        </p>
      </div>

      <div className="mt-4 flex-1 px-1">
        <h3 className="display text-[1.65rem] leading-[1.1]">{event.name}</h3>
        <p className="mt-2 flex items-start gap-1.5 text-haze">
          <MapPinIcon className="mt-1 size-4 shrink-0" aria-hidden />
          {event.venue}
        </p>
        {event.description && <p className="mt-2 line-clamp-2 text-sm text-haze/85">{event.description}</p>}
      </div>

      <div className="mt-5 flex items-end gap-4 border-t border-seam px-1 pt-4">
        <div className="min-w-0 flex-1">
          <p className="tabular text-xl font-semibold">{formatRupees(event.price)}</p>
          <SeatMeter event={event} started={state.state === "started"} className="mt-2" />
        </div>
        {state.state === "open" ? (
          <button
            type="button"
            aria-label={`Book ${event.name}`}
            onClick={() => onBook(event)}
            className={clsx(buttonBase, buttonStyles.primary, "shrink-0 px-6")}
          >
            Book
          </button>
        ) : (
          <button type="button" disabled className={clsx(buttonBase, "shrink-0 border border-dashed border-cream/25 text-haze")}>
            {state.state === "sold-out" ? "Sold out" : "Started"}
          </button>
        )}
      </div>
    </article>
  );
}
