import { describe, expect, it } from "vitest";

import { EMPTY_FILTERS, isEmpty, parseFilters, serializeFilters, toSearchQuery } from "./filters";

describe("filters in the address bar", () => {
  it("round-trips through a query string", () => {
    const filters = {
      ...EMPTY_FILTERS,
      text: "ragas",
      categories: ["concert", "theatre"] as const,
      venue: "Mumbai",
      from: "2027-01-10",
      to: "2027-01-20",
      maxPrice: "1500",
    };

    const query = serializeFilters({ ...filters, categories: [...filters.categories] });

    expect(parseFilters(query)).toEqual({ ...filters, categories: ["concert", "theatre"] });
  });

  it("leaves empty fields out of the query string", () => {
    expect(serializeFilters({ ...EMPTY_FILTERS, venue: "Pune" })).toBe("venue=Pune");
    expect(serializeFilters(EMPTY_FILTERS)).toBe("");
  });

  it("ignores categories it does not know", () => {
    expect(parseFilters("category=karaoke&category=sports").categories).toEqual(["sports"]);
  });

  it("knows when nothing is set", () => {
    expect(isEmpty(EMPTY_FILTERS)).toBe(true);
    expect(isEmpty({ ...EMPTY_FILTERS, minPrice: "0" })).toBe(false);
  });
});

describe("toSearchQuery", () => {
  it("maps every filter onto the API's parameters", () => {
    const query = toSearchQuery(
      {
        text: "raga",
        categories: ["concert", "festival"],
        venue: "Kutch",
        from: "2027-01-10",
        to: "2027-01-12",
        minPrice: "100",
        maxPrice: "900",
      },
      "+05:30",
    );

    expect(query.get("q")).toBe("raga");
    expect(query.getAll("category")).toEqual(["concert", "festival"]);
    expect(query.get("venue")).toBe("Kutch");
    expect(query.get("date_from")).toBe("2027-01-10T00:00:00+05:30");
    expect(query.get("date_to")).toBe("2027-01-12T23:59:59.999+05:30");
    expect(query.get("price_min")).toBe("100");
    expect(query.get("price_max")).toBe("900");
  });

  it("sends nothing for empty filters", () => {
    expect(toSearchQuery(EMPTY_FILTERS, "+05:30").toString()).toBe("");
  });
});
