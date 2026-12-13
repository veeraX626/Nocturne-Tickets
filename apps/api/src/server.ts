/**
 * Process entry point: load configuration, check the database schema is
 * current, start listening, and shut down cleanly on SIGINT/SIGTERM.
 */
import "dotenv/config";

import { loadConfig } from "./config/env.js";
import { buildContainer } from "./container.js";
import { pendingMigrations } from "./db/migrate.js";
import { createApp } from "./http/app.js";

const config = loadConfig();
const container = buildContainer(config);

try {
  const pending = await pendingMigrations(container.pool);
  if (pending.length > 0) {
    console.error(`[api] ${pending.length} migration(s) not applied (${pending.join(", ")}). Run: npm run db:migrate`);
    await container.close();
    process.exit(1);
  }
} catch (error) {
  console.error(`[api] cannot reach PostgreSQL at startup: ${(error as Error).message}`);
  await container.close();
  process.exit(1);
}

const server = createApp(container).listen(config.port, () => {
  console.log(`[api] Nocturne API listening on http://localhost:${config.port} (${config.env})`);
  console.log(`[api] payments through the ${container.payments.gatewayName} gateway; holds last ${config.payments.holdMinutes} min`);
  console.log(
    config.email.transport === "smtp"
      ? `[api] emails sent over SMTP to ${new URL(config.email.smtpUrl!).host} from ${config.email.from}`
      : `[api] emails written to ${config.email.outboxDir}/ as .eml files (set EMAIL_TRANSPORT=smtp to send them)`,
  );
});
container.sweeper.start(config.payments.sweepSeconds);
container.emailDispatcher.start(config.email.dispatchSeconds);

let stopping = false;
async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  console.log(`[api] ${signal} received, closing`);
  server.close();
  await container.close();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
