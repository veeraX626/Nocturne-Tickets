import { Router } from "express";

import { problems } from "../../domain/errors.js";
import type { Clock } from "../../domain/clock.js";
import type { IdempotencyRepository } from "../../repositories/ports.js";
import type { BookingWithEvent } from "../../domain/booking.js";
import type { Ticket } from "../../domain/ticket.js";
import type { BookingService } from "../../services/booking-service.js";
import type { TicketService } from "../../services/ticket-service.js";
import { bookingCriteriaSchema, seatTopUpSchema, ticketRequestSchema } from "../../validators/bookings.js";
import { validate } from "../../validators/common.js";
import { parseId } from "../../validators/events.js";
import { authorize, currentUser } from "../middleware/authenticate.js";
import { idempotent } from "../middleware/idempotency.js";
import type { RequestHandler } from "express";
import { presentBooking, presentEvent, presentGuestBooking, presentTicket } from "../presenters.js";
import { eventId } from "./events.js";

function bookingId(raw: unknown): number {
  const id = parseId(raw);
  if (id === undefined) throw problems.notFound(`There is no booking with id ${String(raw)}.`);
  return id;
}

/** POST /api/events/:id/book and /add-seats; added to the events router. */
export function eventBookingRoutes(bookings: BookingService, clock: Clock, keys: IdempotencyRepository, signedIn: RequestHandler) {
  return (router: Router): void => {
    router.post("/:id/book", signedIn, idempotent(keys, clock), async (request, response) => {
      const { tickets } = validate(ticketRequestSchema, request.body);
      const booking = await bookings.book(currentUser(response), eventId(request.params.id), tickets);
      response.status(201).location(`/api/bookings/${booking.id}`).json(presentBooking(booking, clock.now()));
    });

    router.post("/:id/add-seats", signedIn, authorize("admin"), async (request, response) => {
      const { seats } = validate(seatTopUpSchema, request.body);
      response.json(presentEvent(await bookings.addSeats(eventId(request.params.id), seats)));
    });
  };
}

/** A guest's own booking, with its tickets (QR tokens are shown to the booker only). */
const withTickets = (booking: BookingWithEvent, tickets: Ticket[] | undefined, now: Date) => ({
  ...presentBooking(booking, now),
  issued_tickets: (tickets ?? []).map((ticket) => presentTicket(ticket, booking.tickets)),
});

/** /api/bookings. Mounted behind authenticate(). */
export function bookingRoutes(bookings: BookingService, tickets: TicketService, clock: Clock): Router {
  const router = Router();

  router.get("/me", async (_request, response) => {
    const now = clock.now();
    const mine = await bookings.mine(currentUser(response));
    const issued = await tickets.forBookings(mine);
    response.json(mine.map((b) => withTickets(b, issued.get(b.id), now)));
  });

  router.get("/", authorize("admin"), async (request, response) => {
    const criteria = validate(bookingCriteriaSchema, request.query);
    const page = await bookings.overview(criteria);
    const now = clock.now();
    response.json({
      items: page.items.map((b) => presentGuestBooking(b, now)),
      total: page.total,
      limit: criteria.limit,
      offset: criteria.offset,
    });
  });

  router.get("/:id", async (request, response) => {
    const viewer = currentUser(response);
    const booking = await bookings.bookingFor(viewer, bookingId(request.params.id));
    if (booking.userId !== viewer.id) return void response.json(presentBooking(booking, clock.now()));
    const issued = await tickets.forBookings([booking]);
    response.json(withTickets(booking, issued.get(booking.id), clock.now()));
  });

  router.post("/:id/cancel", async (request, response) => {
    const booking = await bookings.cancel(currentUser(response), bookingId(request.params.id));
    response.json(presentBooking(booking, clock.now()));
  });

  return router;
}
