import type { EventItem } from "@/lib/types";

export interface Day {
  /** Local calendar date, YYYY-MM-DD. */
  key: string;
  /** "Today", "Tomorrow" or "Saturday 16 January". */
  label: string;
  weekday: string;
  dayOfMonth: string;
  month: string;
  events: EventItem[];
}

interface Options {
  now?: Date;
  timeZone?: string;
}

const DAY_MS = 86_400_000;

/** Group events by the calendar day they start on, in the viewer's time zone. */
export function groupByDay(events: EventItem[], { now = new Date(), timeZone }: Options = {}): Day[] {
  const keyOf = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  const long = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "long", day: "numeric", month: "long" });
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short" });

  const today = keyOf.format(now);
  const tomorrow = keyOf.format(new Date(now.getTime() + DAY_MS));

  const sorted = [...events].sort(
    (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime() || a.id - b.id,
  );
  const days = new Map<string, Day>();
  for (const event of sorted) {
    const start = new Date(event.starts_at);
    const key = keyOf.format(start);
    let day = days.get(key);
    if (!day) {
      const bits = Object.fromEntries(parts.formatToParts(start).map((p) => [p.type, p.value]));
      day = {
        key,
        label: key === today ? "Today" : key === tomorrow ? "Tomorrow" : long.format(start).replace(",", ""),
        weekday: bits.weekday ?? "",
        dayOfMonth: bits.day ?? "",
        month: bits.month ?? "",
        events: [],
      };
      days.set(key, day);
    }
    day.events.push(event);
  }
  return [...days.values()];
}

export interface Month {
  /** Local calendar month, YYYY-MM. */
  key: string;
  /** "December 2026". */
  label: string;
  /** Each event with the day it falls on, soonest first. */
  entries: { event: EventItem; day: Day }[];
}

/** Group events by the calendar month they start in, each still knowing its day. */
export function groupByMonth(events: EventItem[], options: Options = {}): Month[] {
  const name = new Intl.DateTimeFormat("en-GB", { timeZone: options.timeZone, month: "long", year: "numeric" });
  const months = new Map<string, Month>();
  for (const day of groupByDay(events, options)) {
    const key = day.key.slice(0, 7);
    let month = months.get(key);
    if (!month) {
      month = { key, label: name.format(new Date(day.events[0]!.starts_at)), entries: [] };
      months.set(key, month);
    }
    for (const event of day.events) month.entries.push({ event, day });
  }
  return [...months.values()];
}
