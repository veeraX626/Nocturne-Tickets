/** Use cases for bookings. Knows nothing about HTTP. */
import {
  effectiveStatus,
  newReference,
  type BookingCriteria,
  type BookingWithEvent,
  type GuestBooking,
} from "../domain/booking.js";
import type { Clock } from "../domain/clock.js";
import { problems } from "../domain/errors.js";
import { hasStarted, type Event } from "../domain/event.js";
import { isAdmin, type User } from "../domain/user.js";
import type { Notifier } from "../notifications/notifier.js";
import type { Repositories, UnitOfWork } from "../repositories/ports.js";
import type { PaymentService } from "./payment-service.js";
import type { TicketService } from "./ticket-service.js";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Why seats could not be taken from `event`: the right refusal for the state it is in. */
export function seatRefusal(event: Event | undefined, eventId: number, wanted: number, now: Date): Error {
  if (!event) return problems.notFound(`There is no event with id ${eventId}.`);
  if (hasStarted(event, now)) {
    return problems.conflict("event-started", `${event.name} has already started, so it can no longer be booked.`);
  }
  if (event.seatsAvailable === 0) {
    return problems.conflict("sold-out", `${event.code} is sold out.`, { seats_available: 0 });
  }
  return problems.conflict(
    "not-enough-seats",
    `Only ${plural(event.seatsAvailable, "seat is", "seats are")} left for ${event.code}.`,
    { seats_available: event.seatsAvailable, requested: wanted },
  );
}

export class BookingService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
    private readonly payments: PaymentService,
    private readonly holdMinutes: number,
    private readonly notifier: Notifier,
    private readonly tickets: TicketService,
  ) {}

  /**
   * Book `tickets` seats. Seats are taken by one conditional UPDATE inside a
   * transaction; if it touches no row, the event is read only to explain why.
   * A priced booking starts as a hold with a payment to complete; a free one
   * is confirmed at once.
   */
  async book(user: User, eventId: number, tickets: number): Promise<BookingWithEvent> {
    const now = this.clock.now();
    const closed: string[] = [];
    const id = await this.uow.transaction(async (repos) => {
      // Lazy expiry: holds on this event that ran out are released first, so
      // an abandoned checkout never blocks a buyer between sweeper runs.
      // Locks follow the usual order (booking, then event, then payment).
      for (const lapsed of await repos.bookings.lockLapsedHolds(now, 100, eventId)) {
        const payment = lapsed.payment ? await repos.payments.lock(lapsed.payment.id) : undefined;
        if (payment?.gatewayRef) closed.push(payment.gatewayRef);
        await this.payments.expireHold(repos, lapsed, payment, now);
      }
      const event = await repos.events.takeSeats(eventId, tickets, now);
      if (!event) throw seatRefusal(await repos.events.findLive(eventId), eventId, tickets, now);
      // Without gateway keys a priced booking is refused (503) and rolled back: no seats are held.
      if (event.pricePaise > 0) this.payments.assertReady();
      const bookingId = await this.insertBooking(repos, user, event, tickets, now);
      if (event.pricePaise > 0) {
        await this.payments.newPaymentFor(repos, bookingId, event.pricePaise * tickets, now);
      } else {
        await this.tickets.issue(repos, { id: bookingId, eventId: event.id, tickets }, now);
        await this.notifier.bookingConfirmed(repos, bookingId, now);
      }
      return bookingId;
    });
    for (const ref of closed) await this.payments.closeQuietly(ref);
    const booking = (await this.uow.repos.bookings.findWithEvent(id))!;
    // Order-based gateways (Razorpay) open the order at the pay step instead.
    if (!booking.payment || this.payments.opensOnDemand) return booking;
    await this.payments.open(booking, user);
    return (await this.uow.repos.bookings.findWithEvent(id))!;
  }

  private async insertBooking(repos: Repositories, user: User, event: Event, tickets: number, now: Date): Promise<number> {
    const priced = event.pricePaise > 0;
    // References are random; on the rare clash, draw again.
    for (let attempt = 0; attempt < 5; attempt++) {
      const booking = await repos.bookings.insert({
        reference: newReference(),
        userId: user.id,
        eventId: event.id,
        tickets,
        unitPricePaise: event.pricePaise,
        status: priced ? "pending" : "confirmed",
        bookedAt: now,
        holdExpiresAt: priced ? new Date(now.getTime() + this.holdMinutes * 60_000) : null,
      });
      if (booking) return booking.id;
    }
    throw new Error("Could not draw a unique booking reference");
  }

  async addSeats(eventId: number, seats: number): Promise<Event> {
    const now = this.clock.now();
    const event = await this.uow.repos.events.addSeats(eventId, seats, now);
    if (event) return event;
    const current = await this.uow.repos.events.findLive(eventId);
    if (!current) throw problems.notFound(`There is no event with id ${eventId}.`);
    throw problems.conflict("event-started", `${current.name} has already started; seats can't be added now.`);
  }

  mine(user: User): Promise<BookingWithEvent[]> {
    return this.uow.repos.bookings.listForUser(user.id);
  }

  /** One booking, for its booker or an admin. Anyone else gets the same 404 as a missing id. */
  async bookingFor(viewer: User, id: number): Promise<BookingWithEvent> {
    const booking = await this.uow.repos.bookings.findWithEvent(id);
    if (!booking || (booking.userId !== viewer.id && !isAdmin(viewer))) {
      throw problems.notFound(`There is no booking with id ${id}.`);
    }
    return booking;
  }

  overview(criteria: BookingCriteria): Promise<{ items: GuestBooking[]; total: number }> {
    return this.uow.repos.bookings.overview(criteria);
  }

  /**
   * Cancel a booking: the booking and its event are locked together
   * (FOR UPDATE OF b, e), so simultaneous cancellations queue up and only
   * the first finds it confirmed and returns the seats.
   */
  async cancel(user: User, id: number): Promise<BookingWithEvent> {
    const now = this.clock.now();
    const plan = await this.uow.transaction(async (repos) => {
      const booking = await repos.bookings.lockWithEvent(id);
      if (!booking) throw problems.notFound(`There is no booking with id ${id}.`);
      if (booking.userId !== user.id) throw problems.forbidden("Only the person who made this booking can cancel it.");
      if (booking.status === "cancelled") {
        throw problems.conflict("already-cancelled", `Booking ${booking.reference} is already cancelled.`);
      }
      if (effectiveStatus(booking, now) === "expired") {
        throw problems.conflict("hold-expired", `The hold on booking ${booking.reference} has already run out; its seats are back on sale.`);
      }
      if (hasStarted(booking.event, now)) {
        throw problems.conflict("event-started", `${booking.event.name} has already started, so this booking can't be cancelled.`);
      }
      await repos.bookings.markCancelled(booking.id, now);
      await repos.events.returnSeats(booking.eventId, booking.tickets, now);
      await this.tickets.cancel(repos, booking.id);
      const plan = await this.payments.release(repos, booking.id, now, "cancelled_by_guest");
      await this.notifier.bookingCancelled(repos, booking.id, now);
      return plan;
    });
    // Refunds talk to the gateway, so they happen after the commit.
    await this.payments.afterRelease(plan);
    return (await this.uow.repos.bookings.findWithEvent(id))!;
  }

  /** Withdrawal listener: an event leaving the programme cancels its bookings; paid ones get refunded. */
  readonly voidBookingsOf = async (repos: Repositories, event: Event, now: Date): Promise<void> => {
    const cancelled = await repos.bookings.cancelLiveForEvent(event.id, now);
    for (const booking of cancelled) {
      await this.tickets.cancel(repos, booking.id);
      await this.payments.release(repos, booking.id, now, "event_withdrawn");
      await this.notifier.eventWithdrawn(repos, booking.id, now);
    }
    const seats = cancelled.reduce((sum, booking) => sum + booking.tickets, 0);
    if (seats > 0) await repos.events.returnSeats(event.id, seats, now);
  };

  /** After a withdrawal commits: make the refunds it marked as due. */
  readonly refundWithdrawn = async (): Promise<void> => {
    await this.payments.refundAllDue();
  };
}
