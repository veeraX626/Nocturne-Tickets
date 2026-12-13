import pg from "pg";

import { migrate } from "../../src/db/migrate.js";

/**
 * Runs once before the whole suite: wipes the test database's public schema
 * and applies every migration, so the suite always starts from the same
 * schema the API runs on in production.
 */
export default async function setup(): Promise<void> {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/nocturne_test";
  const pool = new pg.Pool({ connectionString: url, max: 2 });
  try {
    await pool.query("DROP SCHEMA IF EXISTS public CASCADE");
    await pool.query("CREATE SCHEMA public");
    await migrate(pool);
  } catch (error) {
    throw new Error(
      `Could not prepare the test database at ${url.replace(/:[^:@/]+@/, ":***@")}. ` +
        `Is PostgreSQL running and does the database exist? (${String(error)})`,
      { cause: error },
    );
  } finally {
    await pool.end();
  }
}
