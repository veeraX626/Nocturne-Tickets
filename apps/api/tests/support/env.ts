/**
 * Environment for every test file. Integration tests need a real PostgreSQL
 * database; point TEST_DATABASE_URL at one (CI starts a service container).
 */
process.env.TEST_DATABASE_URL ??= "postgresql://postgres:postgres@localhost:5432/nocturne_test";
process.env.TZ = "UTC";
