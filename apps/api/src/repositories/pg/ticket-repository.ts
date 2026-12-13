import type { Queryable } from "../../db/pool.js";
import type { NewTicket, Ticket, TicketAtDoor, TicketStatus } from "../../domain/ticket.js";
import type { TicketRepository } from "../ports.js";

interface TicketRow {
  id: number;
  booking_id: number;
  event_id: number;
  seat_number: number;
  ticket_code: string;
  qr_token: string;
  status: TicketStatus;
  checked_in_at: Date | null;
  checked_in_by: number | null;
  created_at: Date;
}

interface DoorRow extends TicketRow {
  seats: number;
  reference: string;
  event_name: string;
  event_code: string;
  guest_name: string;
}

const toTicket = (row: TicketRow): Ticket => ({
  id: row.id,
  bookingId: row.booking_id,
  eventId: row.event_id,
  seatNumber: row.seat_number,
  ticketCode: row.ticket_code,
  qrToken: row.qr_token,
  status: row.status,
  checkedInAt: row.checked_in_at,
  checkedInBy: row.checked_in_by,
  createdAt: row.created_at,
});

const toDoor = (row: DoorRow): TicketAtDoor => ({
  ...toTicket(row),
  seats: row.seats,
  reference: row.reference,
  eventName: row.event_name,
  eventCode: row.event_code,
  guestName: row.guest_name,
});

const AT_DOOR = `SELECT t.*, b.tickets AS seats, b.reference, e.name AS event_name, e.code AS event_code, u.full_name AS guest_name
                   FROM tickets t
                   JOIN bookings b ON b.id = t.booking_id
                   JOIN events e ON e.id = t.event_id
                   JOIN users u ON u.id = b.user_id`;

export class PgTicketRepository implements TicketRepository {
  constructor(private readonly db: Queryable) {}

  async insertMany(tickets: NewTicket[], at: Date): Promise<number> {
    let created = 0;
    for (const ticket of tickets) {
      // ON CONFLICT: a seat already ticketed (a replayed confirmation) stays as it is.
      const result = await this.db.query(
        `INSERT INTO tickets (booking_id, event_id, seat_number, ticket_code, qr_token, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (booking_id, seat_number) DO NOTHING`,
        [ticket.bookingId, ticket.eventId, ticket.seatNumber, ticket.ticketCode, ticket.qrToken, at],
      );
      created += result.rowCount ?? 0;
    }
    return created;
  }

  async listForBookings(bookingIds: number[]): Promise<Ticket[]> {
    if (bookingIds.length === 0) return [];
    const { rows } = await this.db.query<TicketRow>(
      "SELECT * FROM tickets WHERE booking_id = ANY($1::int[]) ORDER BY booking_id, seat_number",
      [bookingIds],
    );
    return rows.map(toTicket);
  }

  async cancelForBooking(bookingId: number): Promise<number> {
    const result = await this.db.query("UPDATE tickets SET status = 'cancelled' WHERE booking_id = $1 AND status = 'valid'", [bookingId]);
    return result.rowCount ?? 0;
  }

  async checkIn(ticketCode: string, by: number, at: Date): Promise<TicketAtDoor | undefined> {
    // One conditional UPDATE: of two simultaneous scans, only one finds it valid.
    const { rows } = await this.db.query<TicketRow>(
      `UPDATE tickets SET status = 'checked_in', checked_in_at = $3, checked_in_by = $2
        WHERE ticket_code = $1 AND status = 'valid'
        RETURNING id`,
      [ticketCode, by, at],
    );
    return rows[0] ? this.findAtDoor(ticketCode) : undefined;
  }

  async findAtDoor(ticketCode: string): Promise<TicketAtDoor | undefined> {
    const { rows } = await this.db.query<DoorRow>(`${AT_DOOR} WHERE t.ticket_code = $1`, [ticketCode]);
    return rows[0] && toDoor(rows[0]);
  }

  async doorCount(eventId?: number): Promise<{ checkedIn: number; admissible: number }> {
    const { rows } = await this.db.query<{ checked_in: number; admissible: number }>(
      `SELECT COUNT(*) FILTER (WHERE status = 'checked_in') AS checked_in,
              COUNT(*) FILTER (WHERE status IN ('valid', 'checked_in')) AS admissible
         FROM tickets WHERE ($1::int IS NULL OR event_id = $1)`,
      [eventId ?? null],
    );
    return { checkedIn: rows[0]?.checked_in ?? 0, admissible: rows[0]?.admissible ?? 0 };
  }
}
