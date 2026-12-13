import { defineConfig } from "vitest/config";

/**
 * Unit tests run in memory; integration tests talk to a real PostgreSQL
 * database (TEST_DATABASE_URL). They share that one database, so test files
 * run one after another and every test starts from empty tables.
 */
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: ["./tests/support/global-setup.ts"],
    setupFiles: ["./tests/support/env.ts"],
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/server.ts", "src/cli/**"],
      reporter: ["text-summary", "text", "html", "lcov"],
      thresholds: { lines: 90, functions: 90, branches: 80, statements: 90 },
    },
  },
});
