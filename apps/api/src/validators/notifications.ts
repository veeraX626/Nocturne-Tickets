import { z } from "zod";

const queryInt = (field: string, min: number, max: number) =>
  z
    .string()
    .regex(/^\d{1,18}$/, `${field} must be a whole number`)
    .transform(Number)
    .refine((n) => n >= min && n <= max, `${field} must be between ${min} and ${max}`);

/** GET /api/notifications?limit=20&before=123 */
export const notificationPageSchema = z.strictObject({
  limit: queryInt("limit", 1, 100).default(20),
  before: queryInt("before", 1, Number.MAX_SAFE_INTEGER).optional(),
});

/** GET /api/emails?status=failed&limit=25&offset=0 (box office) */
export const outboxCriteriaSchema = z.strictObject({
  status: z.enum(["queued", "sending", "sent", "failed"], { error: "status must be one of queued, sending, sent, failed" }).optional(),
  limit: queryInt("limit", 1, 100).default(25),
  offset: queryInt("offset", 0, 1_000_000).default(0),
});
