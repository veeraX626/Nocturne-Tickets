import type { Queryable } from "../../db/pool.js";
import type { LoginFailureRepository } from "../ports.js";

export class PgLoginFailureRepository implements LoginFailureRepository {
  constructor(private readonly db: Queryable) {}

  async record(key: string, at: Date): Promise<void> {
    await this.db.query("INSERT INTO login_failures (key, failed_at) VALUES ($1, $2)", [key, at]);
  }

  async since(key: string, since: Date): Promise<Date[]> {
    const { rows } = await this.db.query<{ failed_at: Date }>(
      "SELECT failed_at FROM login_failures WHERE key = $1 AND failed_at >= $2 ORDER BY failed_at",
      [key, since],
    );
    return rows.map((row) => row.failed_at);
  }

  async clear(key: string): Promise<void> {
    await this.db.query("DELETE FROM login_failures WHERE key = $1", [key]);
  }

  async prune(before: Date): Promise<void> {
    await this.db.query("DELETE FROM login_failures WHERE failed_at < $1", [before]);
  }
}
