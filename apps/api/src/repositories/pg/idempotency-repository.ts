import type { Queryable } from "../../db/pool.js";
import type { IdempotencyRepository, StoredResponse } from "../ports.js";

export class PgIdempotencyRepository implements IdempotencyRepository {
  constructor(private readonly db: Queryable) {}

  async claim(userId: number, key: string, requestHash: string, at: Date): Promise<boolean> {
    const { rowCount } = await this.db.query(
      `INSERT INTO idempotency_keys (user_id, key, request_hash, created_at) VALUES ($1, $2, $3, $4)
       ON CONFLICT DO NOTHING`,
      [userId, key, requestHash, at],
    );
    return rowCount === 1;
  }

  async find(userId: number, key: string): Promise<StoredResponse | undefined> {
    const { rows } = await this.db.query<{
      request_hash: string; status_code: number | null; content_type: string | null; location: string | null; response_body: string | null;
    }>("SELECT * FROM idempotency_keys WHERE user_id = $1 AND key = $2", [userId, key]);
    const row = rows[0];
    return row && {
      requestHash: row.request_hash,
      statusCode: row.status_code,
      contentType: row.content_type,
      location: row.location,
      body: row.response_body,
    };
  }

  async complete(userId: number, key: string, response: { statusCode: number; contentType: string | null; location: string | null; body: string }, at: Date): Promise<void> {
    await this.db.query(
      `UPDATE idempotency_keys
          SET status_code = $3, content_type = $4, location = $5, response_body = $6, completed_at = $7
        WHERE user_id = $1 AND key = $2`,
      [userId, key, response.statusCode, response.contentType, response.location, response.body, at],
    );
  }

  async release(userId: number, key: string): Promise<void> {
    await this.db.query("DELETE FROM idempotency_keys WHERE user_id = $1 AND key = $2", [userId, key]);
  }

  async forgetOlderThan(userId: number, cutoff: Date): Promise<void> {
    await this.db.query("DELETE FROM idempotency_keys WHERE user_id = $1 AND created_at < $2", [userId, cutoff]);
  }
}
