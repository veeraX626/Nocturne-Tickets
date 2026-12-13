import { z } from "zod";

/** POST /api/admin/tickets/check-in: a scanned QR payload or a typed ticket code. */
export const checkInSchema = z.object({
  code: z.string({ error: "code is required" }).trim().min(1, "Scan a QR code or type a ticket code").max(200, "That code is too long"),
});

export const doorCountSchema = z.object({
  event_id: z.coerce.number().int().positive().optional(),
});
