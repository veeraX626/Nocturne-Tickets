import { z } from "zod";

import { digitsOnly, luhnValid } from "../payments/cards.js";
import type { ConfirmInput } from "../services/payment-service.js";

const card = z.object({
  number: z
    .string({ error: "card.number is required" })
    .refine((value) => luhnValid(value), "Check the card number: it isn't a valid card number.")
    .transform(digitsOnly),
  exp_month: z.number({ error: "Enter the expiry month (1 to 12)." }).int().min(1, "Enter the expiry month (1 to 12).").max(12, "Enter the expiry month (1 to 12)."),
  exp_year: z.number({ error: "Enter the expiry year." }).int().min(2000, "Enter the expiry year.").max(2100, "Enter the expiry year."),
  cvc: z.string({ error: "Enter the 3 or 4 digit security code." }).regex(/^\d{3,4}$/, "Enter the 3 or 4 digit security code."),
  holder: z.string().trim().max(80, "The name on the card is too long.").default(""),
});

/** Either a card to charge or the one-time password for a challenged payment. */
export const confirmSchema = z
  .union([
    z.object({ card }),
    z.object({ otp: z.string().trim().regex(/^\d{4,8}$/, "Enter the one-time password (digits only).") }),
  ], { error: "Send a card to charge or the one-time password." })
  .transform(
    (body): ConfirmInput =>
      "card" in body
        ? { card: { number: body.card.number, expMonth: body.card.exp_month, expYear: body.card.exp_year, cvc: body.card.cvc, holder: body.card.holder } }
        : { otp: body.otp },
  );
