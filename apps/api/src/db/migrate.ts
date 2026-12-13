/**
 * A small, strict migration runner for plain SQL files.
 *
 * Files in migrations/ are applied in name order (0001_..., 0002_...), each in
 * its own transaction, and recorded in schema_migrations with a checksum. An
 * applied file that has since been edited stops the run: history is fixed,
 * so a change needs a new migration. An advisory lock keeps two processes
 * (say, two containers starting together) from migrating at the same time.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import type pg from "pg";

// The build copies migrations/ into dist/migrations, so compiled code finds
// them beside itself; from source they are read from the package folder.
const BUNDLED = fileURLToPath(new URL("../migrations", import.meta.url));
export const MIGRATIONS_DIR = existsSync(BUNDLED) ? BUNDLED : fileURLToPath(new URL("../../migrations", import.meta.url));
const LOCK_KEY = 727_001; // any constant shared by every Nocturne process

interface MigrationFile {
  version: string;
  sql: string;
  checksum: string;
}

function readMigrations(dir: string): MigrationFile[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => {
      const sql = readFileSync(join(dir, name), "utf8").replace(/\r\n/g, "\n");
      return {
        version: name.replace(/\.sql$/, ""),
        sql,
        checksum: createHash("sha256").update(sql).digest("hex"),
      };
    });
}

async function ensureLog(client: pg.PoolClient): Promise<void> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version    text PRIMARY KEY,
      checksum   text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
}

async function appliedChecksums(client: pg.PoolClient): Promise<Map<string, string>> {
  const { rows } = await client.query<{ version: string; checksum: string }>(
    "SELECT version, checksum FROM schema_migrations",
  );
  return new Map(rows.map((row) => [row.version, row.checksum]));
}

/** Apply every pending migration. Returns the versions applied, in order. */
export async function migrate(pool: pg.Pool, dir: string = MIGRATIONS_DIR): Promise<string[]> {
  const files = readMigrations(dir);
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [LOCK_KEY]);
    await ensureLog(client);
    const applied = await appliedChecksums(client);
    const done: string[] = [];
    for (const file of files) {
      const known = applied.get(file.version);
      if (known !== undefined) {
        if (known !== file.checksum) {
          throw new Error(`Migration ${file.version} changed after it was applied; add a new migration instead.`);
        }
        continue;
      }
      try {
        await client.query("BEGIN");
        await client.query(file.sql);
        await client.query("INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)", [
          file.version,
          file.checksum,
        ]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${file.version} failed and was rolled back: ${(error as Error).message}`, {
          cause: error,
        });
      }
      done.push(file.version);
    }
    return done;
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [LOCK_KEY]).catch(() => undefined);
    client.release();
  }
}

/** Versions present on disk but not yet applied to this database. */
export async function pendingMigrations(pool: pg.Pool, dir: string = MIGRATIONS_DIR): Promise<string[]> {
  const client = await pool.connect();
  try {
    await ensureLog(client);
    const applied = await appliedChecksums(client);
    return readMigrations(dir)
      .map((file) => file.version)
      .filter((version) => !applied.has(version));
  } finally {
    client.release();
  }
}
