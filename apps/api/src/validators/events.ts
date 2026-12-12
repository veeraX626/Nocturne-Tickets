import { z } from "zod";

import { CATEGORIES, type EventDraft } from "../domain/event.js";
import { isWholePaise, toPaise } from "../domain/money.js";
import { text } from "./common.js";

/** ISO-8601 date-time that states its offset: "2027-01-15T19:30:00+05:30" or "...Z". */
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/i;

export const instant = (field: string) =>
  z
    .string({ error: `${field} must be an ISO date-time with a time zone, e.g. 2027-01-15T19:30:00+05:30` })
    .trim()
    .regex(INSTANT, `${field} must be an ISO date-time with a time zone, e.g. 2027-01-15T19:30:00+05:30`)
    .transform((value, ctx) => {
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) {
        ctx.addIssue({ code: "custom", message: `${field} is not a real date` });
        return z.NEVER;
      }
      return date;
    });

export const category = z.enum(CATEGORIES, { error: `category must be one of ${CATEGORIES.join(", ")}` });

const rupees = z
  .number({ error: "price must be a number of rupees, e.g. 1250 or 1250.50" })
  .min(0, "price must not be negative")
  .max(1_000_000, "price must be at most 1000000")
  .refine(isWholePaise, "price can have at most two decimal places");

const seatCount = z
  .number({ error: "seats_available must be a whole number" })
  .int("seats_available must be a whole number")
  .min(0, "seats_available must not be negative")
  .max(200_000, "seats_available must be at most 200000");

export const eventDraftSchema = z
  .object({
    code: z
      .string({ error: "code is required" })
      .trim()
      .regex(/^[A-Za-z0-9][A-Za-z0-9-]{2,15}$/, "code must be 3 to 16 letters, digits or hyphens")
      .transform((value) => value.toUpperCase()),
    name: text("name", 120),
    venue: text("venue", 160),
    category,
    description: z.string().trim().max(2000, "description must be at most 2000 characters").default(""),
    starts_at: instant("starts_at"),
    price: rupees,
    seats_available: seatCount,
  })
  .transform(
    (body): EventDraft => ({
      code: body.code,
      name: body.name,
      venue: body.venue,
      category: body.category,
      description: body.description,
      startsAt: body.starts_at,
      pricePaise: toPaise(body.price),
      seatsAvailable: body.seats_available,
    }),
  );

/** A positive integer path id; anything else is treated as "no such thing". */
export const parseId = (raw: unknown): number | undefined => {
  const id = typeof raw === "string" && /^\d{1,9}$/.test(raw) ? Number(raw) : NaN;
  return id > 0 ? id : undefined;
};
