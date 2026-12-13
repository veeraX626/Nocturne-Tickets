import type { Payment } from "./types";

/** The sandbox card that always approves, offered as a one-tap fill. */
export const TEST_CARD = { number: "4242 4242 4242 4242", expiry: "12/34", cvc: "123" } as const;

/** Digits in groups of four, as printed on the card (up to 19 digits). */
export function formatCardNumber(value: string): string {
  return value.replace(/\D/g, "").slice(0, 19).replace(/(\d{4})(?=\d)/g, "$1 ");
}

/** MM/YY, adding the slash as the guest types. */
export function formatExpiry(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
}

/** "12/30" → { month: 12, year: 2030 }; undefined until both parts are there. */
export function parseExpiry(value: string): { month: number; year: number } | undefined {
  const match = /^(\d{2})\/(\d{2})$/.exec(value);
  if (!match) return undefined;
  return { month: Number(match[1]), year: 2000 + Number(match[2]) };
}

const BRANDS: Record<string, string> = { visa: "Visa", mastercard: "Mastercard", amex: "American Express", rupay: "RuPay", discover: "Discover" };

/** "Visa •••• 4242", or "card" when the gateway didn't say. */
export function cardLabel(payment: Pick<Payment, "card_brand" | "card_last4">): string {
  if (!payment.card_last4) return "card";
  const brand = payment.card_brand ? (BRANDS[payment.card_brand] ?? payment.card_brand) : "Card";
  return `${brand} •••• ${payment.card_last4}`;
}
