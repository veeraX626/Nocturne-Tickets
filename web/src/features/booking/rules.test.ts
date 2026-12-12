import { describe, expect, it } from "vitest";

import { anEvent } from "@/test/fixtures";

import { availability, seatTone, ticketChoices } from "./rules";

const now = new Date("2027-01-10T12:00:00Z");

describe("availability", () => {
  it("is open while seats are left and the event is ahead", () => {
    const event = anEvent({ starts_at: "2027-01-11T14:00:00Z", seats_available: 5 });

    expect(availability(event, now)).toEqual({ state: "open", seatsLeft: 5 });
  });

  it("is sold out when no seats are left", () => {
    const event = anEvent({ starts_at: "2027-01-11T14:00:00Z", seats_available: 0 });

    expect(availability(event, now)).toEqual({ state: "sold-out" });
  });

  it("is started from the start time onwards, even with seats left", () => {
    const event = anEvent({ starts_at: "2027-01-10T12:00:00Z", seats_available: 40 });

    expect(availability(event, now)).toEqual({ state: "started" });
  });

  it("reports started before sold out", () => {
    const event = anEvent({ starts_at: "2027-01-09T12:00:00Z", seats_available: 0 });

    expect(availability(event, now).state).toBe("started");
  });
});

describe("seatTone", () => {
  it("is calm with plenty of seats", () => {
    expect(seatTone(anEvent({ seats_available: 200, capacity: 300 }))).toBe("plenty");
  });

  it("warns when ten or fewer are left", () => {
    expect(seatTone(anEvent({ seats_available: 10, capacity: 2000 }))).toBe("few");
  });

  it("warns when under a tenth of a big room is left", () => {
    expect(seatTone(anEvent({ seats_available: 90, capacity: 1000 }))).toBe("few");
  });

  it("is none when sold out", () => {
    expect(seatTone(anEvent({ seats_available: 0 }))).toBe("none");
  });
});

describe("ticketChoices", () => {
  it("offers one to eight quick picks", () => {
    expect(ticketChoices(120)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("never offers more than the seats left", () => {
    expect(ticketChoices(3)).toEqual([1, 2, 3]);
  });

  it("offers nothing when sold out", () => {
    expect(ticketChoices(0)).toEqual([]);
  });
});
