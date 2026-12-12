import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { migrate, pendingMigrations } from "../../src/db/migrate.js";

// A private schema, so these tests never touch the suite's real tables.
const pool = new pg.Pool({
  connectionString: process.env.TEST_DATABASE_URL,
  options: "-c search_path=migration_lab",
  max: 2,
});
afterAll(() => pool.end());

function folder(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "nocturne-migrations-"));
  for (const [name, sql] of Object.entries(files)) writeFileSync(join(dir, name), sql);
  return dir;
}

beforeEach(async () => {
  await pool.query("DROP SCHEMA IF EXISTS migration_lab CASCADE");
  await pool.query("CREATE SCHEMA migration_lab");
});

describe("the migration runner", () => {
  it("applies migrations in order and records each one", async () => {
    const dir = folder({
      "0002_add_column.sql": "ALTER TABLE widgets ADD COLUMN colour text;",
      "0001_create.sql": "CREATE TABLE widgets (id int primary key);",
    });
    expect(await migrate(pool, dir)).toEqual(["0001_create", "0002_add_column"]);
    const { rows } = await pool.query("SELECT version FROM schema_migrations ORDER BY version");
    expect(rows.map((r) => r.version)).toEqual(["0001_create", "0002_add_column"]);
  });

  it("does nothing the second time", async () => {
    const dir = folder({ "0001_create.sql": "CREATE TABLE widgets (id int primary key);" });
    await migrate(pool, dir);
    expect(await migrate(pool, dir)).toEqual([]);
    expect(await pendingMigrations(pool, dir)).toEqual([]);
  });

  it("lists what has not been applied yet", async () => {
    const dir = folder({ "0001_create.sql": "CREATE TABLE widgets (id int primary key);" });
    expect(await pendingMigrations(pool, dir)).toEqual(["0001_create"]);
  });

  it("rolls a failing migration back completely", async () => {
    const dir = folder({
      "0001_create.sql": "CREATE TABLE widgets (id int primary key);",
      "0002_broken.sql": "CREATE TABLE gadgets (id int); SELECT * FROM no_such_table;",
    });
    await expect(migrate(pool, dir)).rejects.toThrow(/0002_broken/);
    const { rows } = await pool.query("SELECT to_regclass('migration_lab.gadgets') AS t");
    expect(rows[0].t).toBeNull();
    expect(await pendingMigrations(pool, dir)).toEqual(["0002_broken"]);
  });

  it("refuses to run when an applied migration was edited afterwards", async () => {
    const dir = folder({ "0001_create.sql": "CREATE TABLE widgets (id int primary key);" });
    await migrate(pool, dir);
    writeFileSync(join(dir, "0001_create.sql"), "CREATE TABLE widgets (id bigint primary key);");
    await expect(migrate(pool, dir)).rejects.toThrow(/changed after it was applied/);
  });
});
