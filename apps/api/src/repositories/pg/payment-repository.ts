import type { Queryable } from "../../db/pool.js";
import type { GatewayName, LedgerEntry, LedgerKind, Payment, PaymentStatus } from "../../domain/payment.js";
import type { PaymentRepository } from "../ports.js";

export interface PaymentRow {
  id: number;
  booking_id: number;
  gateway: GatewayName;
  gateway_ref: string | null;
  gateway_payment_ref: string | null;
  amount_paise: number;
  currency: string;
  status: PaymentStatus;
  checkout_url: string | null;
  card_brand: string | null;
  card_last4: string | null;
  failure_code: string | null;
  failure_message: string | null;
  challenge_attempts: number;
  refunded_paise: number;
  created_at: Date;
  updated_at: Date;
  succeeded_at: Date | null;
  refunded_at: Date | null;
}

export const PAYMENT_DATES = ["created_at", "updated_at", "succeeded_at", "refunded_at"];

export const toPayment = (row: PaymentRow): Payment => ({
  id: row.id,
  bookingId: row.booking_id,
  gateway: row.gateway,
  gatewayRef: row.gateway_ref,
  gatewayPaymentRef: row.gateway_payment_ref,
  amountPaise: row.amount_paise,
  currency: row.currency,
  status: row.status,
  checkoutUrl: row.checkout_url,
  cardBrand: row.card_brand,
  cardLast4: row.card_last4,
  failureCode: row.failure_code,
  failureMessage: row.failure_message,
  challengeAttempts: row.challenge_attempts,
  refundedPaise: row.refunded_paise,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  succeededAt: row.succeeded_at,
  refundedAt: row.refunded_at,
});

export class PgPaymentRepository implements PaymentRepository {
  constructor(private readonly db: Queryable) {}

  private async one(sql: string, params: unknown[]): Promise<Payment | undefined> {
    const { rows } = await this.db.query<PaymentRow>(sql, params);
    return rows[0] && toPayment(rows[0]);
  }

  async insert(payment: { bookingId: number; gateway: GatewayName; amountPaise: number; currency: string; at: Date }): Promise<Payment> {
    return (await this.one(
      `INSERT INTO payments (booking_id, gateway, amount_paise, currency, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 'requires_payment', $5, $5) RETURNING *`,
      [payment.bookingId, payment.gateway, payment.amountPaise, payment.currency, payment.at],
    ))!;
  }

  findById(id: number): Promise<Payment | undefined> {
    return this.one("SELECT * FROM payments WHERE id = $1", [id]);
  }

  lock(id: number): Promise<Payment | undefined> {
    return this.one("SELECT * FROM payments WHERE id = $1 FOR UPDATE", [id]);
  }

  lockForBooking(bookingId: number): Promise<Payment | undefined> {
    return this.one("SELECT * FROM payments WHERE booking_id = $1 FOR UPDATE", [bookingId]);
  }

  findByGatewayRef(gateway: GatewayName, gatewayRef: string): Promise<Payment | undefined> {
    return this.one("SELECT * FROM payments WHERE gateway = $1 AND gateway_ref = $2", [gateway, gatewayRef]);
  }

  async attachIntent(id: number, gatewayRef: string, checkoutUrl: string | null, at: Date): Promise<boolean> {
    // Only the first intent sticks: two racing "open" calls cannot swap the order under the guest.
    const { rowCount } = await this.db.query(
      "UPDATE payments SET gateway_ref = $2, checkout_url = $3, updated_at = $4 WHERE id = $1 AND gateway_ref IS NULL",
      [id, gatewayRef, checkoutUrl, at],
    );
    return rowCount === 1;
  }

  async markSucceeded(id: number, details: { gatewayPaymentRef: string; brand: string | null; last4: string | null }, at: Date): Promise<void> {
    await this.db.query(
      `UPDATE payments
          SET status = 'succeeded', gateway_payment_ref = $2,
              card_brand = COALESCE($3, card_brand), card_last4 = COALESCE($4, card_last4),
              failure_code = NULL, failure_message = NULL, challenge_attempts = 0,
              succeeded_at = $5, updated_at = $5
        WHERE id = $1`,
      [id, details.gatewayPaymentRef, details.brand, details.last4, at],
    );
  }

  async markDeclined(id: number, details: { code: string; message: string; brand: string | null; last4: string | null }, at: Date): Promise<void> {
    await this.db.query(
      `UPDATE payments
          SET status = 'requires_payment', failure_code = $2, failure_message = $3,
              card_brand = $4, card_last4 = $5, challenge_attempts = 0, updated_at = $6
        WHERE id = $1`,
      [id, details.code, details.message, details.brand, details.last4, at],
    );
  }

  async markRequiresAction(id: number, details: { brand: string; last4: string }, at: Date): Promise<void> {
    await this.db.query(
      `UPDATE payments
          SET status = 'requires_action', card_brand = $2, card_last4 = $3,
              failure_code = NULL, failure_message = NULL, challenge_attempts = 0, updated_at = $4
        WHERE id = $1`,
      [id, details.brand, details.last4, at],
    );
  }

  async recordChallengeMiss(id: number, attempts: number, at: Date): Promise<void> {
    await this.db.query("UPDATE payments SET challenge_attempts = $2, updated_at = $3 WHERE id = $1", [id, attempts, at]);
  }

  async setStatus(id: number, status: PaymentStatus, at: Date): Promise<void> {
    await this.db.query("UPDATE payments SET status = $2, updated_at = $3 WHERE id = $1", [id, status, at]);
  }

  async markRefunded(id: number, refundedPaise: number, at: Date): Promise<void> {
    await this.db.query(
      "UPDATE payments SET status = 'refunded', refunded_paise = $2, refunded_at = $3, updated_at = $3 WHERE id = $1",
      [id, refundedPaise, at],
    );
  }

  async refundsDue(limit: number): Promise<Payment[]> {
    const { rows } = await this.db.query<PaymentRow>(
      "SELECT * FROM payments WHERE status = 'refund_pending' ORDER BY updated_at LIMIT $1",
      [limit],
    );
    return rows.map(toPayment);
  }

  async record(entry: { paymentId: number; kind: LedgerKind; amountPaise: number; gatewayRef?: string | null; detail?: object; at: Date }): Promise<void> {
    await this.db.query(
      `INSERT INTO payment_transactions (payment_id, kind, amount_paise, gateway_ref, detail, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [entry.paymentId, entry.kind, entry.amountPaise, entry.gatewayRef ?? null, JSON.stringify(entry.detail ?? {}), entry.at],
    );
  }

  async ledger(paymentId: number): Promise<LedgerEntry[]> {
    const { rows } = await this.db.query<{
      id: number; payment_id: number; kind: LedgerKind; amount_paise: number; gateway_ref: string | null; detail: Record<string, unknown>; created_at: Date;
    }>("SELECT * FROM payment_transactions WHERE payment_id = $1 ORDER BY id", [paymentId]);
    return rows.map((row) => ({
      id: row.id,
      paymentId: row.payment_id,
      kind: row.kind,
      amountPaise: row.amount_paise,
      gatewayRef: row.gateway_ref,
      detail: row.detail,
      createdAt: row.created_at,
    }));
  }

  /** Remember a webhook delivery; false if it was seen before. */
  async rememberWebhook(gateway: GatewayName, eventId: string, type: string, at: Date): Promise<boolean> {
    const { rowCount } = await this.db.query(
      `INSERT INTO webhook_events (gateway, event_id, type, received_at) VALUES ($1, $2, $3, $4)
       ON CONFLICT DO NOTHING`,
      [gateway, eventId, type, at],
    );
    return rowCount === 1;
  }
}
