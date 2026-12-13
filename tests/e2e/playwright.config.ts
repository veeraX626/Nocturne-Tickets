/**
 * End-to-end tests against the real stack: the browser drives the Vite dev
 * server, which proxies /api to the Express API running on its own
 * PostgreSQL database (emptied, migrated and seeded with the demo programme
 * before the run). Payments go through the built-in sandbox gateway, and
 * emails are written as .eml files to a temporary folder.
 * Nothing is mocked.
 *
 *   npm run test:e2e        (from the repository root)
 */
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { defineConfig, devices } from "@playwright/test";

// Set once in the main process; workers inherit the environment.
process.env.E2E_ADMIN_EMAIL ??= "host@nocturne.app";
process.env.E2E_ADMIN_PASSWORD ??= `E2e-${randomBytes(6).toString("hex")}`;
// Emails the API sends during the run are written here as .eml files.
process.env.E2E_OUTBOX_DIR ??= join(tmpdir(), `nocturne-e2e-outbox-${randomBytes(4).toString("hex")}`);
const DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/nocturne_e2e";

const API_PORT = 4011;
const WEB_PORT = 5199;

export default defineConfig({
  testDir: ".",
  outputDir: "./test-results",
  // One database for the run, so tests go one at a time.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "./playwright-report" }]] : "list",
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    locale: "en-IN",
    timezoneId: "Asia/Kolkata",
    trace: "retain-on-failure",
    ...(process.env.E2E_CHANNEL ? { channel: process.env.E2E_CHANNEL } : {}),
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "phone", use: { ...devices["Pixel 7"] }, grep: /@phone/ },
  ],
  webServer: [
    {
      command:
        "node tests/e2e/prepare-db.mjs && npm run db:migrate --silent && npm run db:seed --silent && npx tsx apps/api/src/server.ts",
      cwd: "../..",
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: "pipe",
      env: {
        NODE_ENV: "development",
        PORT: String(API_PORT),
        DATABASE_URL,
        JWT_SECRET: randomBytes(32).toString("hex"),
        JWT_EXPIRES_IN: "2h",
        BCRYPT_ROUNDS: "4",
        CORS_ORIGIN: `http://localhost:${WEB_PORT}`,
        SEED_ADMIN_EMAIL: process.env.E2E_ADMIN_EMAIL,
        SEED_ADMIN_PASSWORD: process.env.E2E_ADMIN_PASSWORD,
        SEED_ADMIN_NAME: "Box Office",
        PAYMENT_GATEWAY: "sandbox",
        HOLD_MINUTES: "10",
        PUBLIC_WEB_URL: `http://localhost:${WEB_PORT}`,
        EMAIL_TRANSPORT: "file",
        EMAIL_OUTBOX_DIR: process.env.E2E_OUTBOX_DIR,
        EMAIL_DISPATCH_SECONDS: "1",
      },
    },
    {
      command: `npx vite --port ${WEB_PORT} --strictPort`,
      cwd: "../../apps/web",
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { NOCTURNE_API: `http://127.0.0.1:${API_PORT}` },
    },
  ],
});
