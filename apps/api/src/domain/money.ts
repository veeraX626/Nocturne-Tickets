/**
 * Money is held as whole paise (integers) everywhere inside the API and only
 * turned into rupees (a JSON number such as 1250.5) at the edge.
 */
export const toPaise = (rupees: number): number => Math.round(rupees * 100);
export const toRupees = (paise: number): number => paise / 100;

/** True when `rupees` has at most two decimal places (no fractions of a paisa). */
export const isWholePaise = (rupees: number): boolean => Math.abs(rupees * 100 - Math.round(rupees * 100)) < 1e-6;

/** "₹1,250.50" style text for messages. */
export const formatRupees = (paise: number): string =>
  `₹${toRupees(paise).toLocaleString("en-IN", { minimumFractionDigits: paise % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
