import { describe, expect, it } from "vitest";

import { countdown } from "./countdown";

const at = (iso: string) => new Date(iso);

describe("countdown", () => {
  it("splits the time left into days, hours, minutes and seconds", () => {
    expect(countdown(at("2027-01-03T12:30:15Z"), at("2027-01-01T10:00:00Z"))).toEqual({
      days: 2,
      hours: 2,
      minutes: 30,
      seconds: 15,
      done: false,
    });
  });

  it("drops part seconds rather than rounding up", () => {
    expect(countdown(at("2027-01-01T10:00:01.900Z"), at("2027-01-01T10:00:00Z")).seconds).toBe(1);
  });

  it("stops at zero once the moment has passed", () => {
    expect(countdown(at("2027-01-01T10:00:00Z"), at("2027-01-01T11:00:00Z"))).toEqual({
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      done: true,
    });
  });
});
