/**
 * Sends what the notifier queued. Runs every few seconds: claims due emails
 * (skipping any another worker holds), sends each outside any transaction,
 * then records the outcome. A failed send is retried with exponential
 * backoff; after the last attempt the email is marked failed for the box
 * office to look at. An email left "sending" by a crashed worker is taken
 * back once its lease runs out.
 */
import type { Clock } from "../domain/clock.js";
import type { EmailSender } from "../email/sender.js";
import type { UnitOfWork } from "../repositories/ports.js";

const FIRST_RETRY_MS = 30_000;
const LONGEST_WAIT_MS = 60 * 60_000;

/** 30 s after the first failure, then 1 min, 2 min, 4 min... at most an hour. */
export const retryDelay = (attempts: number): number => Math.min(LONGEST_WAIT_MS, FIRST_RETRY_MS * 2 ** Math.max(0, attempts - 1));

export interface DispatchResult {
  sent: number;
  retried: number;
  failed: number;
}

export class EmailDispatcher {
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(
    private readonly uow: UnitOfWork,
    private readonly sender: EmailSender,
    private readonly clock: Clock,
    private readonly options: { maxAttempts: number; leaseSeconds: number },
  ) {}

  get transport(): string {
    return this.sender.name;
  }

  async dispatch(batch = 20): Promise<DispatchResult> {
    const result: DispatchResult = { sent: 0, retried: 0, failed: 0 };
    const now = this.clock.now();
    const due = await this.uow.repos.emails.claimDue(now, new Date(now.getTime() + this.options.leaseSeconds * 1000), batch);
    for (const email of due) {
      try {
        const { messageId } = await this.sender.send({
          to: { address: email.toAddress, name: email.toName },
          subject: email.subject,
          text: email.textBody,
          html: email.htmlBody,
          headers: { "X-Nocturne-Email": String(email.id) },
        });
        await this.uow.repos.emails.markSent(email.id, messageId, this.clock.now());
        result.sent++;
      } catch (error) {
        const reason = ((error as Error).message || String(error)).slice(0, 500);
        if (email.attempts >= this.options.maxAttempts) {
          await this.uow.repos.emails.markFailed(email.id, reason);
          console.error(`[email] gave up on email ${email.id} to ${email.toAddress} after ${email.attempts} attempts: ${reason}`);
          result.failed++;
        } else {
          await this.uow.repos.emails.markRetry(email.id, reason, new Date(this.clock.now().getTime() + retryDelay(email.attempts)));
          result.retried++;
        }
      }
    }
    return result;
  }

  start(intervalSeconds: number): void {
    this.timer = setInterval(() => {
      if (this.running) return;
      this.running = true;
      this.dispatch()
        .then(({ sent, retried, failed }) => {
          if (sent || retried || failed) console.log(`[email] sent ${sent}, will retry ${retried}, failed ${failed} (${this.sender.name})`);
        })
        .catch((error: Error) => console.error("[email] dispatch failed:", error.message))
        .finally(() => (this.running = false));
    }, intervalSeconds * 1000);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.sender.close?.();
  }
}
