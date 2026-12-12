/** `npm run db:seed`: the house admin (SEED_ADMIN_*) and, into an empty catalogue, the demo programme. */
import "dotenv/config";

import { loadConfig } from "../config/env.js";
import { buildContainer } from "../container.js";
import { seed } from "../services/seed.js";

const config = loadConfig();
const container = buildContainer(config);
const { email, password, name } = config.seedAdmin;
try {
  if (!email || !password) console.warn("SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set: no admin account created.");
  const result = await seed(container, email && password ? { email, password, fullName: name } : undefined);
  if (result.admin) console.log(`Admin ready: ${result.admin}`);
  console.log(result.eventsAdded > 0 ? `Added ${result.eventsAdded} demo events.` : "Catalogue already has events; demo programme skipped.");
} catch (error) {
  console.error(`Seeding failed: ${(error as Error).message}`);
  process.exitCode = 1;
} finally {
  await container.close();
}
