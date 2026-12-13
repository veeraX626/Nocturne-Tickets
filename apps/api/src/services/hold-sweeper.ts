/**
 * Background housekeeping for the payment engine, run every few seconds:
 * expire seat holds whose time ran out (returning their seats) and retry
 * refunds the gateway could not make the first time.
 */
import type { Clock } from "../domain/clock.js";
import type { UnitOfWork } from "../repositories/ports.js";
import type { PaymentService } from "./payment-service.js";

export class HoldSweeper {
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(
    private readonly uow: UnitOfWork,
    private readonly payments: PaymentService,
    private readonly clock: Clock,
  ) {}

  async sweep(batch = 100): Promise<{ expired: number; refunded: number }> {
    const closed: string[] = [];
    const expired = await this.uow.transaction(async (repos) => {
      const now = this.clock.now();
      const lapsed = await repos.bookings.lockLapsedHolds(now, batch);
      for (const booking of lapsed) {
        const payment = booking.payment ? await repos.payments.lock(booking.payment.id) : undefined;
        if (payment?.gatewayRef) closed.push(payment.gatewayRef);
        await this.payments.expireHold(repos, booking, payment, now);
      }
      return lapsed.length;
    });
    for (const ref of closed) await this.payments.closeQuietly(ref);
    const refunded = await this.payments.refundAllDue();
    return { expired, refunded };
  }

  start(intervalSeconds: number): void {
    this.timer = setInterval(() => {
      if (this.running) return;
      this.running = true;
      this.sweep()
        .then(({ expired, refunded }) => {
          if (expired || refunded) console.log(`[sweeper] expired ${expired} hold(s), refunded ${refunded} payment(s)`);
        })
        .catch((error: Error) => console.error("[sweeper] failed:", error.message))
        .finally(() => (this.running = false));
    }, intervalSeconds * 1000);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
