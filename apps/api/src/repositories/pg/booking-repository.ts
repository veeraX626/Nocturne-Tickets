import type { Queryable } from "../../db/pool.js";
import type {
  Booking,
  BookingCriteria,
  BookingStatus,
  BookingWithEvent,
  GuestBooking,
  NewBooking,
} from "../../domain/booking.js";
import type { BookingRepository } from "../ports.js";
import { likePattern, toEvent, type EventRow } from "./event-repository.js";

interface BookingRow {
  id: number;
  reference: string;
  user_id: number;
  event_id: number;
  tickets: number;
  unit_price_paise: number;
  total_price_paise: number;
  status: BookingStatus;
  booked_at: Date;
  cancelled_at: Date | null;
}

const toBooking = (row: BookingRow): Booking => ({
  id: row.id,
  reference: row.reference,
  userId: row.user_id,
  eventId: row.event_id,
  tickets: row.tickets,
  unitPricePaise: row.unit_price_paise,
  totalPricePaise: row.total_price_paise,
  status: row.status,
  bookedAt: row.booked_at,
  cancelledAt: row.cancelled_at,
});

// Bookings and their event come back as two JSON objects from one query.
const WITH_EVENT = `SELECT row_to_json(b) AS booking, row_to_json(e) AS event
                      FROM bookings b JOIN events e ON e.id = b.event_id`;

interface JoinedRow {
  booking: Record<string, unknown>;
  event: Record<string, unknown>;
  guest?: { id: number; full_name: string; email: string };
}

/** row_to_json turns timestamps into strings; bring them back as Dates. */
function revive<T>(row: Record<string, unknown>, dates: string[]): T {
  const copy: Record<string, unknown> = { ...row };
  for (const key of dates) if (typeof copy[key] === "string") copy[key] = new Date(copy[key] as string);
  return copy as T;
}

const toJoined = (row: JoinedRow): BookingWithEvent => ({
  ...toBooking(revive<BookingRow>(row.booking, ["booked_at", "cancelled_at"])),
  event: toEvent(revive<EventRow>(row.event, ["starts_at", "created_at", "updated_at", "withdrawn_at"])),
});

export class PgBookingRepository implements BookingRepository {
  constructor(private readonly db: Queryable) {}

  async insert(booking: NewBooking): Promise<Booking | undefined> {
    const { rows } = await this.db.query<BookingRow>(
      `INSERT INTO bookings (reference, user_id, event_id, tickets, unit_price_paise, total_price_paise, status, booked_at)
       VALUES ($1, $2, $3, $4::integer, $5::integer, $5::integer * $4::integer, $6, $7)
       ON CONFLICT (reference) DO NOTHING
       RETURNING *`,
      [booking.reference, booking.userId, booking.eventId, booking.tickets, booking.unitPricePaise, booking.status, booking.bookedAt],
    );
    return rows[0] && toBooking(rows[0]);
  }

  async findWithEvent(id: number): Promise<BookingWithEvent | undefined> {
    const { rows } = await this.db.query<JoinedRow>(`${WITH_EVENT} WHERE b.id = $1`, [id]);
    return rows[0] && toJoined(rows[0]);
  }

  async lockWithEvent(id: number): Promise<BookingWithEvent | undefined> {
    const { rows } = await this.db.query<JoinedRow>(`${WITH_EVENT} WHERE b.id = $1 FOR UPDATE OF b, e`, [id]);
    return rows[0] && toJoined(rows[0]);
  }

  async listForUser(userId: number): Promise<BookingWithEvent[]> {
    const { rows } = await this.db.query<JoinedRow>(
      `${WITH_EVENT} WHERE b.user_id = $1 ORDER BY b.booked_at DESC, b.id DESC`,
      [userId],
    );
    return rows.map(toJoined);
  }

  async overview(criteria: BookingCriteria): Promise<{ items: GuestBooking[]; total: number }> {
    const where: string[] = [];
    const params: unknown[] = [];
    const add = (sql: (n: string) => string, value: unknown) => {
      params.push(value);
      where.push(sql(`$${params.length}`));
    };
    if (criteria.eventId !== undefined) add((n) => `b.event_id = ${n}`, criteria.eventId);
    if (criteria.status !== undefined) add((n) => `b.status = ${n}`, criteria.status);
    if (criteria.q) {
      add(
        (n) => `(b.reference ILIKE ${n} ESCAPE '\\' OR u.email ILIKE ${n} ESCAPE '\\' OR u.full_name ILIKE ${n} ESCAPE '\\')`,
        likePattern(criteria.q),
      );
    }
    const filter = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    const from = "FROM bookings b JOIN events e ON e.id = b.event_id JOIN users u ON u.id = b.user_id";

    const count = await this.db.query<{ total: number }>(`SELECT COUNT(*) AS total ${from} ${filter}`, params);
    const page = await this.db.query<JoinedRow>(
      `SELECT row_to_json(b) AS booking, row_to_json(e) AS event,
              json_build_object('id', u.id, 'full_name', u.full_name, 'email', u.email) AS guest
         ${from} ${filter}
        ORDER BY b.booked_at DESC, b.id DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, criteria.limit, criteria.offset],
    );
    return {
      total: count.rows[0]?.total ?? 0,
      items: page.rows.map((row) => ({
        ...toJoined(row),
        guest: { id: row.guest!.id, fullName: row.guest!.full_name, email: row.guest!.email },
      })),
    };
  }

  async markCancelled(id: number, at: Date): Promise<void> {
    await this.db.query("UPDATE bookings SET status = 'cancelled', cancelled_at = $2 WHERE id = $1", [id, at]);
  }

  async cancelConfirmedForEvent(eventId: number, at: Date): Promise<Booking[]> {
    const { rows } = await this.db.query<BookingRow>(
      `UPDATE bookings SET status = 'cancelled', cancelled_at = $2
        WHERE event_id = $1 AND status = 'confirmed'
        RETURNING *`,
      [eventId, at],
    );
    return rows.map(toBooking);
  }
}
