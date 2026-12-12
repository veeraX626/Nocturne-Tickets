import { describe, expect, it } from "vitest";

import { formatRupees, totalFor } from "./money";

describe("formatRupees", () => {
  it("drops the paise when there are none", () => {
    expect(formatRupees(1250)).toBe("₹1,250");
  });

  it("keeps two decimals when there are paise", () => {
    expect(formatRupees(1250.5)).toBe("₹1,250.50");
  });

  it("groups large amounts the Indian way", () => {
    expect(formatRupees(125000)).toBe("₹1,25,000");
  });

  it("calls a zero price free", () => {
    expect(formatRupees(0)).toBe("Free");
  });
});

describe("totalFor", () => {
  it("multiplies without floating-point drift", () => {
    expect(totalFor(0.1, 3)).toBe(0.3);
    expect(totalFor(1250.55, 3)).toBe(3751.65);
  });
});
