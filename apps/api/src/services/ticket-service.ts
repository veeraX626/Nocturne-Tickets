/**
 * Tickets: one per seat of a confirmed booking, each with a signed QR token,
 * and the door check-in that admits each ticket exactly once.
 */
import type { Booking } from "../domain/booking.js";
import type { Clock } from "../domain/clock.js";
import { problems } from "../domain/errors.js";
import { newTicketCode, type Ticket, type TicketAtDoor } from "../domain/ticket.js";
import type { User } from "../domain/user.js";
import type { Repositories, UnitOfWork } from "../repositories/ports.js";
import type { QrSigner } from "../security/qr-signer.js";

export interface DoorResult {
  ticket: TicketAtDoor;
  count: { checkedIn: number; admissible: number };
}

export class TicketService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly signer: QrSigner,
    private readonly clock: Clock,
  ) {}

  /**
   * Inside the confirming transaction: a ticket for every seat. Safe to run
   * again (a redelivered webhook, a replayed verification): seats that have
   * a ticket keep it, so nothing is ever issued twice.
   */
  async issue(repos: Repositories, booking: Pick<Booking, "id" | "eventId" | "tickets">, at: Date): Promise<number> {
    const tickets = Array.from({ length: booking.tickets }, (_, i) => {
      const ticketCode = newTicketCode();
      return { bookingId: booking.id, eventId: booking.eventId, seatNumber: i + 1, ticketCode, qrToken: this.signer.token(ticketCode) };
    });
    return repos.tickets.insertMany(tickets, at);
  }

  /** Inside the cancelling transaction: the booking's tickets stop admitting anyone. */
  cancel(repos: Repositories, bookingId: number): Promise<number> {
    return repos.tickets.cancelForBooking(bookingId);
  }

  /**
   * Tickets of these bookings, grouped by booking. Confirmed bookings made
   * before tickets existed get theirs issued here, on first view.
   */
  async forBookings(bookings: Booking[]): Promise<Map<number, Ticket[]>> {
    let tickets = await this.uow.repos.tickets.listForBookings(bookings.map((b) => b.id));
    const ticketed = new Set(tickets.map((t) => t.bookingId));
    const legacy = bookings.filter((b) => b.status === "confirmed" && !ticketed.has(b.id));
    if (legacy.length > 0) {
      const now = this.clock.now();
      await this.uow.transaction(async (repos) => {
        for (const booking of legacy) await this.issue(repos, booking, now);
      });
      tickets = await this.uow.repos.tickets.listForBookings(bookings.map((b) => b.id));
    }
    const grouped = new Map<number, Ticket[]>();
    for (const ticket of tickets) grouped.set(ticket.bookingId, [...(grouped.get(ticket.bookingId) ?? []), ticket]);
    return grouped;
  }

  /**
   * Admit the holder of a scanned QR payload (or a typed ticket code). One
   * conditional UPDATE decides, so two scans of one pass admit one person.
   */
  async checkIn(staff: User, scanned: string): Promise<DoorResult> {
    const reading = this.signer.read(scanned);
    if (reading.kind === "unreadable") throw problems.badRequest("unreadable-ticket", "That is not a Nocturne ticket code.");
    if (reading.kind === "tampered") {
      throw problems.badRequest("invalid-ticket-signature", "This QR code's signature does not match: it was altered or forged.");
    }
    const now = this.clock.now();
    const admitted = await this.uow.repos.tickets.checkIn(reading.ticketCode, staff.id, now);
    if (admitted) return { ticket: admitted, count: await this.uow.repos.tickets.doorCount(admitted.eventId) };

    const ticket = await this.uow.repos.tickets.findAtDoor(reading.ticketCode);
    if (!ticket) throw problems.notFound(`There is no ticket ${reading.ticketCode}.`);
    if (ticket.status === "checked_in") {
      throw problems.conflict("already-checked-in", `Ticket ${ticket.ticketCode} was already checked in.`, {
        checked_in_at: ticket.checkedInAt?.toISOString() ?? null,
        ticket_code: ticket.ticketCode,
        event_name: ticket.eventName,
        guest_name: ticket.guestName,
      });
    }
    throw problems.conflict("ticket-cancelled", `Ticket ${ticket.ticketCode} was cancelled and does not admit anyone.`, {
      ticket_code: ticket.ticketCode,
      event_name: ticket.eventName,
    });
  }

  doorCount(eventId?: number) {
    return this.uow.repos.tickets.doorCount(eventId);
  }
}
