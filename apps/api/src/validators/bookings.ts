import { z } from "zod";

import { BOOKING_STATUSES, type BookingCriteria } from "../domain/booking.js";

/** Only a real JSON integer of at least 1: no 2.5, no "2", no true, no null. */
const wholeFromOne = (field: string) =>
  z
    .unknown()
    .refine((value) => typeof value === "number" && Number.isInteger(value) && value >= 1, {
      message: `${field} must be a whole number of at least 1`,
    })
    .refine((value) => typeof value !== "number" || value <= 100_000, { message: `${field} must be at most 100000` })
    .transform((value) => value as number);

export const ticketRequestSchema = z.object({ tickets: wholeFromOne("tickets") });
export const seatTopUpSchema = z.object({ seats: wholeFromOne("seats") });

const queryInt = (field: string, min: number, max: number) =>
  z
    .string()
    .regex(/^\d{1,9}$/, `${field} must be a whole number`)
    .transform(Number)
    .refine((n) => n >= min && n <= max, `${field} must be between ${min} and ${max}`);

export const bookingCriteriaSchema = z
  .object({
    event_id: queryInt("event_id", 1, 2_147_483_647).optional(),
    status: z.enum(BOOKING_STATUSES as [string, ...string[]], { error: `status must be one of ${BOOKING_STATUSES.join(", ")}` }).optional(),
    q: z.string().trim().max(100, "q must be at most 100 characters").optional(),
    limit: queryInt("limit", 1, 100).default(50),
    offset: queryInt("offset", 0, 1_000_000).default(0),
  })
  .transform(
    (query): BookingCriteria => ({
      eventId: query.event_id,
      status: query.status as BookingCriteria["status"],
      q: query.q || undefined,
      limit: query.limit,
      offset: query.offset,
    }),
  );
