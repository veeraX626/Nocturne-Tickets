import clsx from "clsx";

import { seatTone } from "@/features/booking/rules";
import type { EventItem } from "@/lib/types";

/** How full the room is, as a bar, plus the count in words. */
export function SeatMeter({ event, started }: { event: EventItem; started: boolean }) {
  const tone = seatTone(event);
  const taken = event.capacity > 0 ? 1 - event.seats_available / event.capacity : 1;
  const words = started
    ? "Booking closed"
    : tone === "none"
      ? "Sold out"
      : `${event.seats_available} ${event.seats_available === 1 ? "seat" : "seats"} left`;

  return (
    <div className="w-full">
      <div aria-hidden className="h-1.5 w-full overflow-hidden rounded-full bg-rule">
        <div
          className={clsx("h-full rounded-full", tone === "plenty" ? "bg-ink/70" : tone === "few" ? "bg-warn" : "bg-bad")}
          style={{ width: `${Math.round(taken * 100)}%` }}
        />
      </div>
      <p className={clsx("mt-1.5 text-sm tabular", tone === "few" && !started ? "font-semibold text-warn" : "text-ink-soft")}>
        {words}
      </p>
    </div>
  );
}
