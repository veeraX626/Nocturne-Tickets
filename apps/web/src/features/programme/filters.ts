import { CATEGORIES, type Category } from "@/lib/types";

/** What the programme is narrowed by. Values stay strings, exactly as typed. */
export interface Filters {
  text: string;
  categories: Category[];
  venue: string;
  /** Local dates, YYYY-MM-DD. */
  from: string;
  to: string;
  minPrice: string;
  maxPrice: string;
}

export const EMPTY_FILTERS: Filters = {
  text: "",
  categories: [],
  venue: "",
  from: "",
  to: "",
  minPrice: "",
  maxPrice: "",
};

// Short, readable names in the address bar, so a search can be shared as a link.
const KEYS = { text: "q", venue: "venue", from: "from", to: "to", minPrice: "min", maxPrice: "max" } as const;

const isCategory = (value: string): value is Category => (CATEGORIES as readonly string[]).includes(value);

export function parseFilters(search: string): Filters {
  const params = new URLSearchParams(search);
  const filters: Filters = { ...EMPTY_FILTERS, categories: params.getAll("category").filter(isCategory) };
  for (const [field, key] of Object.entries(KEYS) as [keyof typeof KEYS, string][]) {
    filters[field] = params.get(key) ?? "";
  }
  return filters;
}

export function serializeFilters(filters: Filters): string {
  const params = new URLSearchParams();
  for (const [field, key] of Object.entries(KEYS) as [keyof typeof KEYS, string][]) {
    const value = filters[field].trim();
    if (value) params.set(key, value);
  }
  for (const category of filters.categories) params.append("category", category);
  return params.toString();
}

export function isEmpty(filters: Filters): boolean {
  return serializeFilters(filters) === "";
}

/** The viewer's UTC offset on a given local date, as "+05:30". */
export function offsetOn(localDate: string): string {
  const minutes = -new Date(`${localDate}T12:00:00`).getTimezoneOffset();
  const sign = minutes >= 0 ? "+" : "-";
  const abs = Math.abs(minutes);
  return `${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
}

/** Query parameters for GET /api/events/search. Dates cover whole local days. */
export function toSearchQuery(filters: Filters, offset?: string): URLSearchParams {
  const query = new URLSearchParams();
  const put = (key: string, value: string) => value.trim() && query.set(key, value.trim());
  put("q", filters.text);
  for (const category of filters.categories) query.append("category", category);
  put("venue", filters.venue);
  if (filters.from) query.set("date_from", `${filters.from}T00:00:00${offset ?? offsetOn(filters.from)}`);
  if (filters.to) query.set("date_to", `${filters.to}T23:59:59.999${offset ?? offsetOn(filters.to)}`);
  put("price_min", filters.minPrice);
  put("price_max", filters.maxPrice);
  return query;
}
