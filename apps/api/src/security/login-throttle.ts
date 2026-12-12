/**
 * Slows down password guessing: a sliding window of failed sign-ins per key
 * (client address + email). Stored in PostgreSQL, so the count is shared by
 * every API process and survives restarts.
 */
import type { Clock } from "../domain/clock.js";
import type { LoginFailureRepository } from "../repositories/ports.js";

export class LoginThrottle {
  constructor(
    private readonly failures: LoginFailureRepository,
    private readonly clock: Clock,
    private readonly limit: number,
    private readonly windowSeconds: number,
  ) {}

  private windowStart(): Date {
    return new Date(this.clock.now().getTime() - this.windowSeconds * 1000);
  }

  /** Seconds until `key` may try again, or undefined if it may try now. */
  async retryAfter(key: string): Promise<number | undefined> {
    const recent = await this.failures.since(key, this.windowStart());
    if (recent.length < this.limit) return undefined;
    const oldest = recent[recent.length - this.limit]!;
    const freeAt = oldest.getTime() + this.windowSeconds * 1000;
    return Math.max(1, Math.ceil((freeAt - this.clock.now().getTime()) / 1000));
  }

  async recordFailure(key: string): Promise<void> {
    await this.failures.record(key, this.clock.now());
    // Keep the table small: anything older than the window no longer matters.
    await this.failures.prune(this.windowStart());
  }

  async reset(key: string): Promise<void> {
    await this.failures.clear(key);
  }
}
