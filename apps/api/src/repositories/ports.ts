/**
 * Persistence ports. Services depend on these interfaces only; the pg
 * implementations live in ./pg and are chosen in the composition root.
 */
import type { NewUser, Role, User } from "../domain/user.js";

export interface UserRepository {
  findById(id: number): Promise<User | undefined>;
  findByEmail(email: string): Promise<User | undefined>;
  /** Throws {@link DuplicateError} when the email is taken. */
  insert(user: NewUser): Promise<User>;
  updateCredentials(id: number, changes: { passwordHash?: string; role?: Role; fullName?: string }): Promise<void>;
}

export interface LoginFailureRepository {
  record(key: string, at: Date): Promise<void>;
  /** Failures for `key` at or after `since`, oldest first. */
  since(key: string, since: Date): Promise<Date[]>;
  clear(key: string): Promise<void>;
  prune(before: Date): Promise<void>;
}

export interface Repositories {
  users: UserRepository;
  loginFailures: LoginFailureRepository;
}

/**
 * Hands out repositories. `repos` run each statement on its own; inside
 * `transaction` they share one connection and commit or roll back together.
 */
export interface UnitOfWork {
  readonly repos: Repositories;
  transaction<T>(work: (repos: Repositories) => Promise<T>): Promise<T>;
}

/** A unique constraint said no. `constraint` names which one. */
export class DuplicateError extends Error {
  constructor(readonly constraint: string) {
    super(`duplicate value violates ${constraint}`);
    this.name = "DuplicateError";
  }
}
