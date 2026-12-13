import type { Express } from "express";
import type pg from "pg";

import { loadConfig, type Config } from "../../src/config/env.js";
import { buildContainer, type Container, type Overrides } from "../../src/container.js";
import { createApp } from "../../src/http/app.js";

/** Configuration for tests: the test database and cheap password hashing. */
export function testConfig(env: Record<string, string> = {}): Config {
  return loadConfig({
    NODE_ENV: "test",
    DATABASE_URL: process.env.TEST_DATABASE_URL ?? "",
    JWT_SECRET: "test-signing-key-that-is-long-enough-0123456789",
    BCRYPT_ROUNDS: "4",
    CORS_ORIGIN: "http://localhost:5174",
    PAYMENT_GATEWAY: "sandbox",
    PUBLIC_WEB_URL: "http://localhost:5174",
    ...env,
  });
}

export interface Harness {
  app: Express;
  container: Container;
  pool: pg.Pool;
  close(): Promise<void>;
}

/** The real application wired to the test database, with optional fakes. */
export function startHarness(overrides: Overrides = {}, env: Record<string, string> = {}): Harness {
  const container = buildContainer(testConfig(env), overrides);
  return {
    app: createApp(container),
    container,
    pool: container.pool,
    close: () => container.close(),
  };
}

/** Empty every table (except the migration log) so each test starts clean. */
export async function resetDatabase(pool: pg.Pool): Promise<void> {
  const { rows } = await pool.query<{ tablename: string }>(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations'",
  );
  if (rows.length === 0) return;
  const tables = rows.map((r) => `"${r.tablename}"`).join(", ");
  await pool.query(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`);
}
