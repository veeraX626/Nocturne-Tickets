/**
 * Persistence ports. Services depend on these interfaces only; the pg
 * implementations live in ./pg and are chosen in the composition root.
 */
import type { Booking, BookingCriteria, BookingWithEvent, GuestBooking, NewBooking } from "../domain/booking.js";
import type { Event, EventDraft, SearchCriteria } from "../domain/event.js";
import type { GatewayName, LedgerEntry, LedgerKind, Payment, PaymentStatus } from "../domain/payment.js";
import type { EmailStatus, NewEmail, NewNotification, Notification, OutboxEmail } from "../domain/notification.js";
import type { NewTicket, Ticket, TicketAtDoor } from "../domain/ticket.js";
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
  /** Every event ever scheduled, withdrawn ones included. */
  countAll(): Promise<number>;
  /** Atomically take seats from a live, not-started event with enough left; undefined if any check fails. */
  takeSeats(id: number, seats: number, now: Date): Promise<Event | undefined>;
  returnSeats(id: number, seats: number, now: Date): Promise<void>;
  addSeats(id: number, seats: number, now: Date): Promise<Event | undefined>;
}

export interface BookingRepository {
  /** Undefined when the reference is already taken (the caller draws another). */
  insert(booking: NewBooking): Promise<Booking | undefined>;
  findWithEvent(id: number): Promise<BookingWithEvent | undefined>;
  /** The booking and its event, both locked FOR UPDATE until the transaction ends. */
  lockWithEvent(id: number): Promise<BookingWithEvent | undefined>;
  listForUser(userId: number): Promise<BookingWithEvent[]>;
  overview(criteria: BookingCriteria): Promise<{ items: GuestBooking[]; total: number }>;
  markCancelled(id: number, at: Date): Promise<void>;
  markConfirmed(id: number, at: Date): Promise<void>;
  markExpired(id: number, at: Date): Promise<void>;
  /** Pending bookings whose hold has lapsed (of one event, if given), locked (skipping any already locked). */
  lockLapsedHolds(now: Date, limit: number, eventId?: number): Promise<BookingWithEvent[]>;
  /** Cancel every pending or confirmed booking of an event; returns them. */
  cancelLiveForEvent(eventId: number, at: Date): Promise<Booking[]>;
}

export interface PaymentRepository {
  insert(payment: { bookingId: number; gateway: GatewayName; amountPaise: number; currency: string; at: Date }): Promise<Payment>;
  findById(id: number): Promise<Payment | undefined>;
  lock(id: number): Promise<Payment | undefined>;
  lockForBooking(bookingId: number): Promise<Payment | undefined>;
  findByGatewayRef(gateway: GatewayName, gatewayRef: string): Promise<Payment | undefined>;
  /** False when the payment already has an intent (the first one stays). */
  attachIntent(id: number, gatewayRef: string, checkoutUrl: string | null, at: Date): Promise<boolean>;
  markSucceeded(id: number, details: { gatewayPaymentRef: string; brand: string | null; last4: string | null }, at: Date): Promise<void>;
  markDeclined(id: number, details: { code: string; message: string; brand: string | null; last4: string | null }, at: Date): Promise<void>;
  markRequiresAction(id: number, details: { brand: string; last4: string }, at: Date): Promise<void>;
  recordChallengeMiss(id: number, attempts: number, at: Date): Promise<void>;
  setStatus(id: number, status: PaymentStatus, at: Date): Promise<void>;
  markRefunded(id: number, refundedPaise: number, at: Date): Promise<void>;
  refundsDue(limit: number): Promise<Payment[]>;
  /** Append to the ledger. Entries are never changed afterwards. */
  record(entry: { paymentId: number; kind: LedgerKind; amountPaise: number; gatewayRef?: string | null; detail?: object; at: Date }): Promise<void>;
  ledger(paymentId: number): Promise<LedgerEntry[]>;
  rememberWebhook(gateway: GatewayName, eventId: string, type: string, at: Date): Promise<boolean>;
}

export interface StoredResponse {
  requestHash: string;
  /** null while the first request is still running. */
  statusCode: number | null;
  contentType: string | null;
  location: string | null;
  body: string | null;
}

export interface IdempotencyRepository {
  /** True if this request now owns the key; false if someone used it before. */
  claim(userId: number, key: string, requestHash: string, at: Date): Promise<boolean>;
  find(userId: number, key: string): Promise<StoredResponse | undefined>;
  complete(userId: number, key: string, response: { statusCode: number; contentType: string | null; location: string | null; body: string }, at: Date): Promise<void>;
  release(userId: number, key: string): Promise<void>;
  forgetOlderThan(userId: number, cutoff: Date): Promise<void>;
}

export interface NotificationRepository {
  /** False when a notification with the same dedupe key already exists. */
  insert(notification: NewNotification): Promise<boolean>;
  listForUser(userId: number, options: { limit: number; before?: number | undefined }): Promise<Notification[]>;
  unreadCount(userId: number): Promise<number>;
  /** Marks it read if it isn't yet; undefined when it is not this user's. */
  markRead(userId: number, id: number, at: Date): Promise<Notification | undefined>;
  markAllRead(userId: number, at: Date): Promise<void>;
}

export interface EmailOutboxRepository {
  /** False when an email with the same dedupe key is already queued or sent. */
  enqueue(email: NewEmail): Promise<boolean>;
  /**
   * Take up to `limit` emails that are due (or whose sender's lease ran out),
   * mark them sending until `leaseUntil` and count the attempt. Rows another
   * worker holds are skipped, so no email is sent twice.
   */
  claimDue(now: Date, leaseUntil: Date, limit: number): Promise<OutboxEmail[]>;
  markSent(id: number, messageId: string, at: Date): Promise<void>;
  markRetry(id: number, error: string, nextAttemptAt: Date): Promise<void>;
  markFailed(id: number, error: string): Promise<void>;
  findById(id: number): Promise<OutboxEmail | undefined>;
  list(criteria: { status?: EmailStatus | undefined; limit: number; offset: number }): Promise<{ items: OutboxEmail[]; total: number }>;
  /** A failed email goes back in the queue with a fresh set of attempts; undefined unless it had failed. */
  requeue(id: number, at: Date): Promise<OutboxEmail | undefined>;
}

export interface TicketRepository {
  /** Insert tickets; seats already ticketed are skipped. Returns how many were created. */
  insertMany(tickets: NewTicket[], at: Date): Promise<number>;
  listForBookings(bookingIds: number[]): Promise<Ticket[]>;
  /** Cancel the booking's still-valid tickets. Returns how many. */
  cancelForBooking(bookingId: number): Promise<number>;
  /** Atomically admit a valid ticket; undefined when it was not valid (or does not exist). */
  checkIn(ticketCode: string, by: number, at: Date): Promise<TicketAtDoor | undefined>;
  findAtDoor(ticketCode: string): Promise<TicketAtDoor | undefined>;
  doorCount(eventId?: number): Promise<{ checkedIn: number; admissible: number }>;
}

export interface Repositories {
  users: UserRepository;
  loginFailures: LoginFailureRepository;
  events: EventRepository;
  bookings: BookingRepository;
  payments: PaymentRepository;
  idempotency: IdempotencyRepository;
  notifications: NotificationRepository;
  emails: EmailOutboxRepository;
  tickets: TicketRepository;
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
