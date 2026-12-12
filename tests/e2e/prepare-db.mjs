/**
 * Give the end-to-end run a clean PostgreSQL database: create it if it is
 * missing, then empty it. Migrations and the demo seed run next, through
 * the API's own npm scripts. Refuses any database whose name lacks "e2e",
 * so a mistyped URL can't wipe real data.
 */
import pg from "pg";

const url = new URL(process.env.DATABASE_URL ?? "");
const name = decodeURIComponent(url.pathname.slice(1));
if (!/e2e/i.test(name)) {
  console.error(`[e2e] refusing to reset "${name}": the database name must contain "e2e".`);
  process.exit(1);
}

const admin = new URL(url);
admin.pathname = "/postgres";
const server = new pg.Client({ connectionString: admin.toString() });
await server.connect();
const { rowCount } = await server.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
if (rowCount === 0) await server.query(`CREATE DATABASE "${name.replaceAll('"', '""')}"`);
await server.end();

const db = new pg.Client({ connectionString: url.toString() });
await db.connect();
await db.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
await db.end();
console.log(`[e2e] ${name} is empty and ready.`);
