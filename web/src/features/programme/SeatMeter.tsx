import clsx from "clsx";

import { seatTone } from "@/features/booking/rules";
import type { EventItem } from "@/lib/types";

/** How full the room is, as a thin bar, plus the count in words. */
export function SeatMeter({ event, started, className }: { event: EventItem; started: boolean; className?: string }) {
  const tone = seatTone(event);
  const taken = event.capacity > 0 ? 1 - event.seats_available / event.capacity : 1;
  const words = started
    ? "Booking closed"
    : tone === "none"
      ? "Sold out"
      : `${event.seats_available} ${event.seats_available === 1 ? "seat" : "seats"} left`;

  return (
    <div className={clsx("w-full", className)}>
      <div aria-hidden className="h-1 w-full overflow-hidden rounded-full bg-cream/12">
        <div
          className={clsx("h-full rounded-full", tone === "plenty" ? "bg-cream/70" : tone === "few" ? "bg-footlight" : "bg-bad")}
          style={{ width: `${Math.max(2, Math.round(taken * 100))}%` }}
        />
      </div>
      <p className={clsx("mt-1.5 text-sm tabular", tone === "few" && !started ? "font-semibold text-footlight" : "text-haze")}>{words}</p>
    </div>
  );
}
