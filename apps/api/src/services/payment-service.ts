/**
 * The payment engine: opens a payment for a held booking, takes card
 * payments (with bank challenges), settles hosted checkouts and webhooks,
 * expires lapsed holds and makes refunds. Every money movement is written
 * to the append-only ledger in the same transaction as the state change.
 *
 * Locks are always taken in the same order (booking, event, then payment)
 * so concurrent requests queue instead of deadlocking.
 */
import { effectiveStatus, type BookingWithEvent } from "../domain/booking.js";
import type { Clock } from "../domain/clock.js";
import { problems } from "../domain/errors.js";
import { formatRupees } from "../domain/money.js";
import { isOpen, MAX_CHALLENGE_ATTEMPTS, wasCharged, type LedgerEntry, type Payment } from "../domain/payment.js";
import type { User } from "../domain/user.js";
import { hasExpired } from "../payments/cards.js";
import type { Card, CheckoutState, PaymentGateway } from "../payments/gateway.js";
import type { Notifier } from "../notifications/notifier.js";
import type { Repositories, UnitOfWork } from "../repositories/ports.js";

export type ConfirmInput = { card: Card } | { otp: string };

/** What happened inside a transaction, acted on after it commits. */
type Outcome =
  | { kind: "settled" }
  | { kind: "challenged" }
  | { kind: "declined"; code: string; message: string }
  | { kind: "otp-wrong"; attemptsLeft: number }
  | { kind: "challenge-failed" }
  | { kind: "expired"; gatewayRef: string | null };

const noSuchPayment = (id: number) => problems.notFound(`There is no payment with id ${id}.`);

export class PaymentService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly gateway: PaymentGateway,
    private readonly clock: Clock,
    private readonly currency: string,
    private readonly notifier: Notifier,
  ) {}

  get gatewayName() {
    return this.gateway.name;
  }

  // -- opening ---------------------------------------------------------------

  /**
   * Ask the gateway for an intent for a freshly held booking. Called after
   * the hold has committed, so no database lock is held during the network
   * call. If the gateway fails, the hold is released and the guest told.
   */
  async open(booking: BookingWithEvent, user: User): Promise<void> {
    const payment = booking.payment!;
    try {
      const intent = await this.gateway.createIntent({
        paymentId: payment.id,
        reference: booking.reference,
        description: `${booking.tickets} × ${booking.event.name}`,
        amountPaise: payment.amountPaise,
        unitAmountPaise: booking.unitPricePaise,
        quantity: booking.tickets,
        currency: payment.currency,
        customerEmail: user.email,
        idempotencyKey: `nocturne-payment-${payment.id}`,
      });
      await this.uow.repos.payments.attachIntent(payment.id, intent.gatewayRef, intent.checkoutUrl, this.clock.now());
    } catch (error) {
      console.error(`[payments] could not open payment ${payment.id}:`, (error as Error).message);
      await this.uow.transaction(async (repos) => {
        const now = this.clock.now();
        const held = await repos.bookings.lockWithEvent(booking.id);
        if (held?.status !== "pending") return;
        await repos.bookings.markCancelled(held.id, now);
        await repos.events.returnSeats(held.eventId, held.tickets, now);
        await repos.payments.setStatus(payment.id, "canceled", now);
      });
      throw problems.badGateway(
        "payment-gateway-unavailable",
        "We couldn't reach the payment provider, so your seats were released. Please try again in a moment.",
      );
    }
  }

  newPaymentFor(repos: Repositories, bookingId: number, amountPaise: number, at: Date): Promise<Payment> {
    return repos.payments.insert({ bookingId, gateway: this.gateway.name, amountPaise, currency: this.currency, at });
  }

  // -- paying ----------------------------------------------------------------

  /** Pay with a card, or answer the bank's one-time-password challenge. */
  async confirm(user: User, paymentId: number, input: ConfirmInput): Promise<BookingWithEvent> {
    const known = await this.uow.repos.payments.findById(paymentId);
    if (!known) throw noSuchPayment(paymentId);

    const outcome = await this.uow.transaction(async (repos): Promise<Outcome> => {
      const now = this.clock.now();
      const booking = await repos.bookings.lockWithEvent(known.bookingId);
      if (!booking || booking.userId !== user.id) throw noSuchPayment(paymentId);
      const payment = (await repos.payments.lock(paymentId))!;

      if (wasCharged(payment)) throw problems.conflict("already-paid", `Booking ${booking.reference} is already paid.`);
      if (effectiveStatus(booking, now) === "expired") {
        if (booking.status === "pending") await this.expireHold(repos, booking, payment, now);
        return { kind: "expired", gatewayRef: payment.gatewayRef };
      }
      if (!isOpen(payment) || booking.status !== "pending") {
        throw problems.conflict("payment-closed", `Booking ${booking.reference} was cancelled, so it can no longer be paid.`);
      }
      if (!this.gateway.chargeCard || !this.gateway.verifyChallenge) {
        throw problems.conflict("use-hosted-checkout", "This payment is completed on the payment provider's page.", {
          checkout_url: payment.checkoutUrl,
        });
      }

      if ("otp" in input) {
        if (payment.status !== "requires_action") {
          throw problems.conflict("no-challenge", "There is no one-time password to enter for this payment.");
        }
        const result = await this.gateway.verifyChallenge(payment.gatewayRef ?? "", input.otp);
        if (result.kind === "succeeded") {
          await this.settle(repos, booking, payment, { gatewayPaymentRef: result.gatewayPaymentRef, brand: null, last4: null }, now);
          return { kind: "settled" };
        }
        const attempts = payment.challengeAttempts + 1;
        if (attempts >= MAX_CHALLENGE_ATTEMPTS) {
          await repos.payments.markDeclined(
            payment.id,
            { code: "authentication_failed", message: "The bank could not confirm it was you.", brand: payment.cardBrand ?? "card", last4: payment.cardLast4 ?? "0000" },
            now,
          );
          await repos.payments.record({ paymentId: payment.id, kind: "decline", amountPaise: payment.amountPaise, detail: { code: "authentication_failed" }, at: now });
          return { kind: "challenge-failed" };
        }
        await repos.payments.recordChallengeMiss(payment.id, attempts, now);
        return { kind: "otp-wrong", attemptsLeft: MAX_CHALLENGE_ATTEMPTS - attempts };
      }

      if (hasExpired(input.card.expMonth, input.card.expYear, now)) {
        throw problems.invalid("card.exp_year: This card has expired.", [{ field: "card.exp_year", message: "This card has expired." }]);
      }
      const result = await this.gateway.chargeCard(payment.gatewayRef ?? "", input.card);
      if (result.kind === "succeeded") {
        await this.settle(repos, booking, payment, result, now);
        return { kind: "settled" };
      }
      if (result.kind === "requires_action") {
        await repos.payments.markRequiresAction(payment.id, result, now);
        await repos.payments.record({ paymentId: payment.id, kind: "challenge", amountPaise: payment.amountPaise, detail: { brand: result.brand, last4: result.last4 }, at: now });
        return { kind: "challenged" };
      }
      await repos.payments.markDeclined(payment.id, result, now);
      await repos.payments.record({
        paymentId: payment.id,
        kind: "decline",
        amountPaise: payment.amountPaise,
        detail: { code: result.code, brand: result.brand, last4: result.last4 },
        at: now,
      });
      return { kind: "declined", code: result.code, message: result.message };
    });

    switch (outcome.kind) {
      case "expired":
        if (outcome.gatewayRef) await this.closeQuietly(outcome.gatewayRef);
        throw problems.conflict("hold-expired", "Your seats were held for a limited time and that time is up. Please book again.");
      case "declined":
        throw problems.paymentRequired("payment-declined", outcome.message, { decline_code: outcome.code });
      case "otp-wrong":
        throw problems.paymentRequired("otp-incorrect", "That one-time password is not right.", { attempts_left: outcome.attemptsLeft });
      case "challenge-failed":
        throw problems.paymentRequired("authentication-failed", "The bank could not confirm it was you. Try the card again or use another one.");
      default:
        return (await this.uow.repos.bookings.findWithEvent(known.bookingId))!;
    }
  }

  /**
   * Money was taken: confirm the booking. If the hold lapsed meanwhile (a
   * hosted checkout finishing late), take the seats again; if they are gone,
   * refund at once rather than keep money for nothing.
   */
  private async settle(
    repos: Repositories,
    booking: BookingWithEvent,
    payment: Payment,
    details: { gatewayPaymentRef: string; brand: string | null; last4: string | null },
    now: Date,
  ): Promise<"confirmed" | "refund-due"> {
    await repos.payments.markSucceeded(payment.id, details, now);
    await repos.payments.record({ paymentId: payment.id, kind: "charge", amountPaise: payment.amountPaise, gatewayRef: details.gatewayPaymentRef, at: now });

    if (booking.status === "pending" || (booking.status === "expired" && (await repos.events.takeSeats(booking.eventId, booking.tickets, now)))) {
      await repos.bookings.markConfirmed(booking.id, now);
      await this.notifier.bookingConfirmed(repos, booking.id, now);
      return "confirmed";
    }
    await repos.payments.setStatus(payment.id, "refund_pending", now);
    return "refund-due";
  }

  // -- hosted checkout (Stripe) -------------------------------------------------

  /** After the guest returns from a hosted checkout: ask the gateway and apply its answer. */
  async sync(user: User, paymentId: number): Promise<BookingWithEvent> {
    const payment = await this.uow.repos.payments.findById(paymentId);
    const booking = payment && (await this.uow.repos.bookings.findWithEvent(payment.bookingId));
    if (!payment || !booking || booking.userId !== user.id) throw noSuchPayment(paymentId);
    if (this.gateway.retrieve && payment.gatewayRef && isOpen(payment)) {
      await this.applyCheckout(payment.gatewayRef, await this.gateway.retrieve(payment.gatewayRef));
    }
    return (await this.uow.repos.bookings.findWithEvent(payment.bookingId))!;
  }

  /** A signed notification from the gateway. Redeliveries are recognised and ignored. */
  async handleWebhook(rawBody: Buffer, signature: string | undefined): Promise<void> {
    if (!this.gateway.parseWebhook) throw problems.notFound("This payment gateway does not send webhooks.");
    let event;
    try {
      event = this.gateway.parseWebhook(rawBody, signature);
    } catch {
      throw problems.badRequest("invalid-signature", "The webhook signature could not be verified.");
    }
    const fresh = await this.uow.repos.payments.rememberWebhook(this.gateway.name, event.id, event.type, this.clock.now());
    if (!fresh || !event.gatewayRef || !event.checkout) return;
    await this.applyCheckout(event.gatewayRef, event.checkout);
  }

  private async applyCheckout(gatewayRef: string, checkout: CheckoutState): Promise<void> {
    if (checkout.state === "open") return;
    const known = await this.uow.repos.payments.findByGatewayRef(this.gateway.name, gatewayRef);
    if (!known) return;
    const refundDue = await this.uow.transaction(async (repos) => {
      const now = this.clock.now();
      const booking = (await repos.bookings.lockWithEvent(known.bookingId))!;
      const payment = (await repos.payments.lock(known.id))!;
      if (checkout.state === "expired") {
        if (booking.status === "pending") await this.expireHold(repos, booking, payment, now);
        return false;
      }
      if (wasCharged(payment)) return false; // already applied
      const result = await this.settle(repos, booking, payment, checkout, now);
      return result === "refund-due";
    });
    if (refundDue) await this.refund(known.id);
  }

  // -- holds, cancellations and refunds ---------------------------------------

  /** Inside a transaction holding the booking lock: the hold ran out. */
  async expireHold(repos: Repositories, booking: BookingWithEvent, payment: Payment | undefined, now: Date): Promise<void> {
    await repos.bookings.markExpired(booking.id, now);
    await repos.events.returnSeats(booking.eventId, booking.tickets, now);
    if (payment && isOpen(payment)) {
      await repos.payments.setStatus(payment.id, "canceled", now);
      await repos.payments.record({ paymentId: payment.id, kind: "void", amountPaise: 0, detail: { reason: "hold_expired" }, at: now });
    }
    await this.notifier.holdExpired(repos, booking.id, now);
  }

  /**
   * Inside a transaction holding the booking lock: the booking is being
   * cancelled. An unpaid payment is voided; a paid one is marked for refund.
   * Returns what to do once the transaction has committed.
   */
  async release(repos: Repositories, bookingId: number, now: Date, reason: string): Promise<{ refund?: number; close?: string }> {
    const payment = await repos.payments.lockForBooking(bookingId);
    if (!payment) return {};
    if (payment.status === "succeeded") {
      await repos.payments.setStatus(payment.id, "refund_pending", now);
      return { refund: payment.id };
    }
    if (isOpen(payment)) {
      await repos.payments.setStatus(payment.id, "canceled", now);
      await repos.payments.record({ paymentId: payment.id, kind: "void", amountPaise: 0, detail: { reason }, at: now });
      return payment.gatewayRef ? { close: payment.gatewayRef } : {};
    }
    return {};
  }

  /** After commit: carry out what release() decided. Failures leave the refund for the sweeper. */
  async afterRelease(plan: { refund?: number; close?: string }): Promise<void> {
    if (plan.refund !== undefined) await this.refund(plan.refund);
    if (plan.close) await this.closeQuietly(plan.close);
  }

  /** Refund whatever is still owed on a refund_pending payment. True once refunded. */
  async refund(paymentId: number): Promise<boolean> {
    const payment = await this.uow.repos.payments.findById(paymentId);
    if (!payment || payment.status !== "refund_pending") return false;
    const owed = payment.amountPaise - payment.refundedPaise;
    let refundRef: string;
    try {
      ({ refundRef } = await this.gateway.refund({
        gatewayRef: payment.gatewayRef ?? "",
        gatewayPaymentRef: payment.gatewayPaymentRef,
        amountPaise: owed,
        // The same key on every retry, so the gateway never refunds twice.
        idempotencyKey: `nocturne-refund-${payment.id}`,
      }));
    } catch (error) {
      console.error(`[payments] refund of payment ${payment.id} (${formatRupees(owed)}) failed, will retry:`, (error as Error).message);
      return false;
    }
    return this.uow.transaction(async (repos) => {
      const now = this.clock.now();
      const locked = (await repos.payments.lock(paymentId))!;
      if (locked.status !== "refund_pending") return false;
      await repos.payments.markRefunded(locked.id, locked.amountPaise, now);
      await repos.payments.record({ paymentId: locked.id, kind: "refund", amountPaise: owed, gatewayRef: refundRef, at: now });
      await this.notifier.refundIssued(repos, locked.bookingId, now);
      return true;
    });
  }

  /** Retry every refund still owed. Returns how many went through. */
  async refundAllDue(limit = 50): Promise<number> {
    let done = 0;
    for (const payment of await this.uow.repos.payments.refundsDue(limit)) {
      if (await this.refund(payment.id)) done++;
    }
    return done;
  }

  async closeQuietly(gatewayRef: string): Promise<void> {
    try {
      await this.gateway.cancel(gatewayRef);
    } catch (error) {
      console.warn(`[payments] could not close ${gatewayRef}:`, (error as Error).message);
    }
  }

  ledger(paymentId: number): Promise<LedgerEntry[]> {
    return this.uow.repos.payments.ledger(paymentId);
  }
}
