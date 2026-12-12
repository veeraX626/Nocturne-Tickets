const whole = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const withPaise = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "₹1,250", "₹1,250.50", "₹1,25,000"; a zero price reads "Free". */
export function formatRupees(amount: number): string {
  if (amount === 0) return "Free";
  return Number.isInteger(amount) ? whole.format(amount) : withPaise.format(amount);
}

/** Price × tickets, done in whole paise so 0.1 × 3 is 0.3, not 0.30000000000000004. */
export function totalFor(unitPrice: number, tickets: number): number {
  return (Math.round(unitPrice * 100) * tickets) / 100;
}
