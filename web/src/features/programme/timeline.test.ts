import { describe, expect, it } from "vitest";

import { anEvent } from "@/test/fixtures";

import { groupByDay, groupByMonth } from "./timeline";

const zone = "Asia/Kolkata";
// 10 Jan 2027, 09:00 in Mumbai
const now = new Date("2027-01-10T03:30:00Z");

describe("groupByDay", () => {
  it("puts events on the local calendar day they start, soonest first", () => {
    const late = anEvent({ name: "Late show", starts_at: "2027-01-10T19:00:00Z" }); // 11 Jan 00:30 IST
    const evening = anEvent({ name: "Evening", starts_at: "2027-01-10T14:00:00Z" }); // 10 Jan 19:30 IST
    const morning = anEvent({ name: "Morning", starts_at: "2027-01-10T04:30:00Z" }); // 10 Jan 10:00 IST

    const days = groupByDay([late, evening, morning], { now, timeZone: zone });

    expect(days.map((d) => d.key)).toEqual(["2027-01-10", "2027-01-11"]);
    expect(days[0]?.events.map((e) => e.name)).toEqual(["Morning", "Evening"]);
    expect(days[1]?.events.map((e) => e.name)).toEqual(["Late show"]);
  });

  it("names today and tomorrow, and spells out later days", () => {
    const days = groupByDay(
      [
        anEvent({ starts_at: "2027-01-10T14:00:00Z" }),
        anEvent({ starts_at: "2027-01-11T14:00:00Z" }),
        anEvent({ starts_at: "2027-01-16T14:00:00Z" }),
      ],
      { now, timeZone: zone },
    );

    expect(days.map((d) => d.label)).toEqual(["Today", "Tomorrow", "Saturday 16 January"]);
    expect(days[2]).toMatchObject({ dayOfMonth: "16", month: "Jan", weekday: "Sat" });
  });

  it("returns nothing for no events", () => {
    expect(groupByDay([], { now, timeZone: zone })).toEqual([]);
  });
});

describe("groupByMonth", () => {
  it("gathers the days of each local month under its name, keeping each event's day", () => {
    const months = groupByMonth(
      [
        anEvent({ name: "New Year's Eve", starts_at: "2026-12-31T14:00:00Z" }),
        anEvent({ name: "Midnight", starts_at: "2026-12-31T19:00:00Z" }), // 1 Jan 00:30 IST
        anEvent({ name: "Later", starts_at: "2027-01-16T14:00:00Z" }),
      ],
      { now: new Date("2026-12-31T03:30:00Z"), timeZone: zone },
    );

    expect(months.map((m) => m.label)).toEqual(["December 2026", "January 2027"]);
    expect(months[1]?.entries.map((e) => [e.event.name, e.day.label])).toEqual([
      ["Midnight", "Tomorrow"],
      ["Later", "Saturday 16 January"],
    ]);
  });

  it("returns nothing for no events", () => {
    expect(groupByMonth([], { now, timeZone: zone })).toEqual([]);
  });
});
