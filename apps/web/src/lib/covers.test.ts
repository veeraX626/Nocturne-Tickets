import { describe, expect, it } from "vitest";

import { coverFor } from "./covers";

describe("coverFor", () => {
  it("gives a demo event its own photograph, ignoring case", () => {
    expect(coverFor({ code: "kiln-lab", category: "workshop" }).src).toBe("/covers/workshop-wheel-800.webp");
  });

  it("picks from the category's set for any other event, the same pick every time", () => {
    const first = coverFor({ code: "NEW-GIG-1", category: "concert" });
    expect(first.src).toMatch(/^\/covers\/concert-[a-z]+-800\.webp$/);
    expect(coverFor({ code: "NEW-GIG-1", category: "concert" })).toEqual(first);
  });

  it("offers a large version for wide frames", () => {
    expect(coverFor({ code: "X", category: "festival" }).srcSet).toMatch(/1600\.webp 1600w$/);
  });
});
