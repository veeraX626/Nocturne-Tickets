import { DuplicateError } from "../ports.js";

interface PgError {
  code?: string;
  constraint?: string;
}

/** Turn PostgreSQL's unique_violation (23505) into a DuplicateError; rethrow anything else. */
export function rethrowDuplicate(error: unknown): never {
  const pgError = error as PgError;
  if (pgError?.code === "23505") throw new DuplicateError(pgError.constraint ?? "unique");
  throw error;
}
