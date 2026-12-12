/**
 * End-to-end tests against the real stack: the browser drives the built-in
 * Vite dev server, which proxies /api to a real FastAPI process on a fresh
 * SQLite file seeded with the demo programme. Nothing is mocked.
 */
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { defineConfig, devices } from "@playwright/test";

// Set once in the main process; workers inherit the environment.
process.env.E2E_ADMIN_EMAIL ??= "host@nocturne.app";
process.env.E2E_ADMIN_PASSWORD ??= `E2e-${randomBytes(6).toString("hex")}`;
process.env.E2E_DATABASE ??= join(tmpdir(), `nocturne-e2e-${Date.now()}.sqlite3`).replaceAll("\\", "/");

const API_PORT = 8011;
const WEB_PORT = 5199;
// The command runs in ../api, so the local virtualenv is a path from there.
const python = process.env.E2E_PYTHON ?? (process.platform === "win32" ? ".venv\\Scripts\\python.exe" : "python");

export default defineConfig({
  testDir: "./e2e",
  // One database for the run, so tests go one at a time.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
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
      command: `${python} -m uvicorn --factory nocturne.main:create_app --port ${API_PORT}`,
      cwd: "../api",
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        NOCTURNE_DATABASE_URL: `sqlite:///${process.env.E2E_DATABASE}`,
        NOCTURNE_JWT_SECRET: randomBytes(32).toString("hex"),
        NOCTURNE_ADMIN_EMAIL: process.env.E2E_ADMIN_EMAIL,
        NOCTURNE_ADMIN_PASSWORD: process.env.E2E_ADMIN_PASSWORD,
        NOCTURNE_SEED_DEMO: "true",
        NOCTURNE_BCRYPT_ROUNDS: "4",
        NOCTURNE_CORS_ORIGINS: `http://localhost:${WEB_PORT}`,
      },
    },
    {
      command: `npx vite --port ${WEB_PORT} --strictPort --bypass-lock`,
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { NOCTURNE_API: `http://127.0.0.1:${API_PORT}` },
    },
  ],
});
