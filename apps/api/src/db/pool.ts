/**
 * PostgreSQL access: one connection pool per process, and a helper that runs
 * a unit of work inside a transaction on a single connection.
 */
import pg from "pg";

// COUNT(*) and other int8 values arrive as strings by default; every count in
// this application fits comfortably in a JavaScript number.
pg.types.setTypeParser(pg.types.builtins.INT8, (value) => Number(value));

/** Anything that can run a query: the pool itself or a client inside a transaction. */
export type Queryable = Pick<pg.Pool, "query"> | pg.PoolClient;

/**
 * Hosted PostgreSQL (Render and most clouds) only accepts TLS. Their
 * certificates are not in Node's store, so the connection is encrypted
 * without verifying the chain. Local and Docker databases stay plain.
 */
export function sslFor(connectionString: string): false | { rejectUnauthorized: false } {
  return /render\.com|sslmode=require/i.test(connectionString) ? { rejectUnauthorized: false } : false;
}

export function createPool(connectionString: string): pg.Pool {
  const ssl = sslFor(connectionString);
  const pool = new pg.Pool({
    // node-postgres would let sslmode in the URL override the ssl option, so it is taken out.
    connectionString: ssl ? connectionString.replace(/([?&])sslmode=[^&]*&?/i, "$1").replace(/[?&]$/, "") : connectionString,
    ssl,
    max: 20,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
  });
  // An idle client losing its connection must not crash the process.
  pool.on("error", (error) => console.error("[db] idle client error:", error.message));
  return pool;
}

/**
 * Run `work` inside BEGIN ... COMMIT on one connection. Any error rolls the
 * whole unit back and is rethrown, so callers never see half-applied changes.
 */
export async function withTransaction<T>(pool: pg.Pool, work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
