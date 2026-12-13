/**
 * A payment for one booking, moving through a small state machine:
 *
 *   requires_payment ──card──▶ succeeded ──cancel──▶ refund_pending ──▶ refunded
 *        │  ▲   │                  ▲
 *        │  │   └─challenge─▶ requires_action ──otp──┘
 *        │  └──decline / failed challenge──┘
 *        └──hold expires / booking cancelled──▶ canceled
 */
export type PaymentStatus = "requires_payment" | "requires_action" | "succeeded" | "canceled" | "refund_pending" | "refunded";
export type GatewayName = "sandbox" | "stripe" | "razorpay";
export type LedgerKind = "charge" | "decline" | "challenge" | "refund" | "void";

export interface Payment {
  id: number;
  bookingId: number;
  gateway: GatewayName;
  gatewayRef: string | null;
  gatewayPaymentRef: string | null;
  amountPaise: number;
  currency: string;
  status: PaymentStatus;
  checkoutUrl: string | null;
  cardBrand: string | null;
  cardLast4: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  challengeAttempts: number;
  refundedPaise: number;
  createdAt: Date;
  updatedAt: Date;
  succeededAt: Date | null;
  refundedAt: Date | null;
}

export interface LedgerEntry {
  id: number;
  paymentId: number;
  kind: LedgerKind;
  amountPaise: number;
  gatewayRef: string | null;
  detail: Record<string, unknown>;
  createdAt: Date;
}

/** Still waiting for the guest to pay. */
export const isOpen = (payment: Pick<Payment, "status">): boolean =>
  payment.status === "requires_payment" || payment.status === "requires_action";

/** Money was taken (and may since have been refunded). */
export const wasCharged = (payment: Pick<Payment, "status">): boolean =>
  payment.status === "succeeded" || payment.status === "refund_pending" || payment.status === "refunded";

export const MAX_CHALLENGE_ATTEMPTS = 3;
