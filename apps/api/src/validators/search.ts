import { z } from "zod";

import type { SearchCriteria } from "../domain/event.js";
import { toPaise } from "../domain/money.js";
import { category, instant } from "./events.js";

const BARE_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

/** A query-string value given at most once. */
const once = <T extends z.ZodType<unknown, string>>(field: string, inner: T) =>
  z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string({ error: `${field} must be given once` }).pipe(inner).optional(),
  );

const phrase = (field: string) => z.string().trim().min(1).max(120, `${field} must be at most 120 characters`);

/** A bare date means that whole UTC day; anything else must be an instant with an offset. */
const bound = (field: string) =>
  z.string().transform((raw, ctx) => {
    if (BARE_DATE.test(raw)) {
      const day = new Date(`${raw}T00:00:00Z`);
      if (!Number.isNaN(day.getTime())) return { at: day, wholeDay: true };
    }
    const parsed = instant(field).safeParse(raw);
    if (!parsed.success) {
      ctx.addIssue({ code: "custom", message: `${field} must be a date (2027-01-15) or a date-time with a time zone` });
      return z.NEVER;
    }
    return { at: parsed.data, wholeDay: false };
  });

const price = (field: string) =>
  z
    .string()
    .trim()
    .regex(/^\d{1,7}(\.\d{1,2})?$/, `${field} must be a number of rupees (at most two decimals), e.g. 500 or 499.50`)
    .transform(Number);

export const searchSchema = z
  .strictObject(
    {
      q: once("q", phrase("q")),
      name: once("name", phrase("name")),
      venue: once("venue", phrase("venue")),
      category: z
        .union([category, z.array(category)])
        .optional()
        .transform((value) => (value === undefined ? [] : Array.isArray(value) ? value : [value])),
      date_from: once("date_from", bound("date_from")),
      date_to: once("date_to", bound("date_to")),
      price_min: once("price_min", price("price_min")),
      price_max: once("price_max", price("price_max")),
    },
    { error: (issue) => (issue.code === "unrecognized_keys" ? "unknown search filter" : undefined) },
  )
  .transform((query, ctx): SearchCriteria => {
    const from = query.date_from;
    const to = query.date_to;
    // [from, until): a whole-day upper bound includes that day; an exact instant includes itself.
    const until = to ? new Date(to.at.getTime() + (to.wholeDay ? DAY_MS : 1)) : undefined;
    const min = query.price_min;
    const max = query.price_max;
    if (min !== undefined && max !== undefined && min > max) {
      ctx.addIssue({ code: "custom", path: ["price_min"], message: "price_min must not be more than price_max" });
    }
    if (from && until && from.at.getTime() >= until.getTime()) {
      ctx.addIssue({ code: "custom", path: ["date_from"], message: "date_from must be before date_to" });
    }
    return {
      q: query.q,
      name: query.name,
      venue: query.venue,
      categories: query.category,
      from: from?.at,
      until,
      minPricePaise: min === undefined ? undefined : toPaise(min),
      maxPricePaise: max === undefined ? undefined : toPaise(max),
    };
  });
