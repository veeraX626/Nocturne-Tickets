/** `npm run db:migrate`: apply pending SQL migrations to DATABASE_URL. */
import "dotenv/config";

import { loadConfig } from "../config/env.js";
import { migrate } from "../db/migrate.js";
import { createPool } from "../db/pool.js";

const config = loadConfig();
const pool = createPool(config.databaseUrl);
try {
  const applied = await migrate(pool);
  console.log(applied.length > 0 ? `Applied ${applied.join(", ")}` : "Database schema is up to date.");
} catch (error) {
  console.error(`Migration failed: ${(error as Error).message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
