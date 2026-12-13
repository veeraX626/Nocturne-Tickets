import { describe, expect, it } from "vitest";

import { anEvent } from "@/test/fixtures";

import { availability, clampTickets, MAX_PER_BOOKING, seatTone } from "./rules";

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

describe("clampTickets (the − / + stepper bounds)", () => {
  it("never goes below one", () => {
    expect(clampTickets(0, 50)).toBe(1);
    expect(clampTickets(-4, 50)).toBe(1);
  });

  it("never goes above the seats left", () => {
    expect(clampTickets(9, 3)).toBe(3);
  });

  it("caps a single booking so a typo cannot buy a stadium", () => {
    expect(clampTickets(5000, 9000)).toBe(MAX_PER_BOOKING);
  });

  it("rounds a typed fraction down to a whole ticket", () => {
    expect(clampTickets(2.7, 10)).toBe(2);
  });

  it("keeps a valid count as it is", () => {
    expect(clampTickets(4, 10)).toBe(4);
  });
});
