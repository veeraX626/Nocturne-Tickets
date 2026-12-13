import { Router } from "express";

import type { TicketAtDoor } from "../../domain/ticket.js";
import type { TicketService } from "../../services/ticket-service.js";
import { validate } from "../../validators/common.js";
import { checkInSchema, doorCountSchema } from "../../validators/tickets.js";
import { currentUser } from "../middleware/authenticate.js";

const presentDoorTicket = (ticket: TicketAtDoor) => ({
  ticket_code: ticket.ticketCode,
  status: ticket.status,
  seat_number: ticket.seatNumber,
  seats: ticket.seats,
  reference: ticket.reference,
  guest_name: ticket.guestName,
  event: { id: ticket.eventId, code: ticket.eventCode, name: ticket.eventName },
  checked_in_at: ticket.checkedInAt?.toISOString() ?? null,
});

/** /api/admin: door operations. Mounted behind authenticate() and authorize("admin"). */
export function adminRoutes(tickets: TicketService): Router {
  const router = Router();

  router.post("/tickets/check-in", async (request, response) => {
    const { code } = validate(checkInSchema, request.body);
    const { ticket, count } = await tickets.checkIn(currentUser(response), code);
    response.json({ ticket: presentDoorTicket(ticket), count: { checked_in: count.checkedIn, admissible: count.admissible } });
  });

  router.get("/tickets/stats", async (request, response) => {
    const { event_id } = validate(doorCountSchema, request.query);
    const count = await tickets.doorCount(event_id);
    response.json({ checked_in: count.checkedIn, admissible: count.admissible });
  });

  return router;
}
