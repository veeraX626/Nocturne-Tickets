/**
 * Persistence ports. Services depend on these interfaces only; the pg
 * implementations live in ./pg and are chosen in the composition root.
 */
import type { Event, EventDraft, SearchCriteria } from "../domain/event.js";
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

export interface EventRepository {
  /** An event that has not been withdrawn. */
  findLive(id: number): Promise<Event | undefined>;
  /** Any event, withdrawn or not (bookings still point at withdrawn ones). */
  findById(id: number): Promise<Event | undefined>;
  /** A live event, locked FOR UPDATE until the transaction ends. */
  lockLive(id: number): Promise<Event | undefined>;
  listLive(options: { includePast: boolean; now: Date }): Promise<Event[]>;
  search(criteria: SearchCriteria, now: Date): Promise<Event[]>;
  /** Throws {@link DuplicateError} when the code is taken by a live event. */
  insert(draft: EventDraft): Promise<Event>;
  updateDetails(id: number, draft: Omit<EventDraft, "seatsAvailable">, now: Date): Promise<Event | undefined>;
  withdraw(id: number, at: Date): Promise<void>;
}

export interface Repositories {
  users: UserRepository;
  loginFailures: LoginFailureRepository;
  events: EventRepository;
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
