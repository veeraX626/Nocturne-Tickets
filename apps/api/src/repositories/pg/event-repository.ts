import type { Queryable } from "../../db/pool.js";
import type { Category, Event, EventDraft, SearchCriteria } from "../../domain/event.js";
import type { EventRepository } from "../ports.js";
import { rethrowDuplicate } from "./errors.js";

export interface EventRow {
  id: number;
  code: string;
  name: string;
  venue: string;
  category: Category;
  description: string;
  starts_at: Date;
  price_paise: number;
  seats_available: number;
  capacity: number;
  created_at: Date;
  updated_at: Date;
  withdrawn_at: Date | null;
}

export const toEvent = (row: EventRow): Event => ({
  id: row.id,
  code: row.code,
  name: row.name,
  venue: row.venue,
  category: row.category,
  description: row.description,
  startsAt: row.starts_at,
  pricePaise: row.price_paise,
  seatsAvailable: row.seats_available,
  capacity: row.capacity,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  withdrawnAt: row.withdrawn_at,
});

/** Make user text safe inside LIKE: % and _ match themselves, not "anything". */
export const likePattern = (text: string): string => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export class PgEventRepository implements EventRepository {
  constructor(private readonly db: Queryable) {}

  async findLive(id: number): Promise<Event | undefined> {
    const { rows } = await this.db.query<EventRow>("SELECT * FROM events WHERE id = $1 AND withdrawn_at IS NULL", [id]);
    return rows[0] && toEvent(rows[0]);
  }

  async findById(id: number): Promise<Event | undefined> {
    const { rows } = await this.db.query<EventRow>("SELECT * FROM events WHERE id = $1", [id]);
    return rows[0] && toEvent(rows[0]);
  }

  async lockLive(id: number): Promise<Event | undefined> {
    const { rows } = await this.db.query<EventRow>(
      "SELECT * FROM events WHERE id = $1 AND withdrawn_at IS NULL FOR UPDATE",
      [id],
    );
    return rows[0] && toEvent(rows[0]);
  }

  async listLive(options: { includePast: boolean; now: Date }): Promise<Event[]> {
    const { rows } = await this.db.query<EventRow>(
      `SELECT * FROM events
        WHERE withdrawn_at IS NULL AND ($1::boolean OR starts_at > $2)
        ORDER BY starts_at, id`,
      [options.includePast, options.now],
    );
    return rows.map(toEvent);
  }

  async search(criteria: SearchCriteria, now: Date): Promise<Event[]> {
    const where = ["withdrawn_at IS NULL", "starts_at > $1"];
    const params: unknown[] = [now];
    const add = (sql: (n: string) => string, value: unknown) => {
      params.push(value);
      where.push(sql(`$${params.length}`));
    };

    if (criteria.q) {
      add((n) => `(name ILIKE ${n} ESCAPE '\\' OR venue ILIKE ${n} ESCAPE '\\' OR code ILIKE ${n} ESCAPE '\\')`, likePattern(criteria.q));
    }
    if (criteria.name) add((n) => `name ILIKE ${n} ESCAPE '\\'`, likePattern(criteria.name));
    if (criteria.venue) add((n) => `venue ILIKE ${n} ESCAPE '\\'`, likePattern(criteria.venue));
    if (criteria.categories.length > 0) add((n) => `category = ANY(${n}::text[])`, criteria.categories);
    if (criteria.from) add((n) => `starts_at >= ${n}`, criteria.from);
    if (criteria.until) add((n) => `starts_at < ${n}`, criteria.until);
    if (criteria.minPricePaise !== undefined) add((n) => `price_paise >= ${n}`, criteria.minPricePaise);
    if (criteria.maxPricePaise !== undefined) add((n) => `price_paise <= ${n}`, criteria.maxPricePaise);

    const { rows } = await this.db.query<EventRow>(
      `SELECT * FROM events WHERE ${where.join(" AND ")} ORDER BY starts_at, id`,
      params,
    );
    return rows.map(toEvent);
  }

  async insert(draft: EventDraft): Promise<Event> {
    try {
      const { rows } = await this.db.query<EventRow>(
        `INSERT INTO events (code, name, venue, category, description, starts_at, price_paise, seats_available, capacity)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8) RETURNING *`,
        [draft.code, draft.name, draft.venue, draft.category, draft.description, draft.startsAt, draft.pricePaise, draft.seatsAvailable],
      );
      return toEvent(rows[0]!);
    } catch (error) {
      rethrowDuplicate(error);
    }
  }

  async updateDetails(id: number, draft: Omit<EventDraft, "seatsAvailable">, now: Date): Promise<Event | undefined> {
    try {
      const { rows } = await this.db.query<EventRow>(
        `UPDATE events
            SET code = $2, name = $3, venue = $4, category = $5, description = $6,
                starts_at = $7, price_paise = $8, updated_at = $9
          WHERE id = $1 AND withdrawn_at IS NULL
          RETURNING *`,
        [id, draft.code, draft.name, draft.venue, draft.category, draft.description, draft.startsAt, draft.pricePaise, now],
      );
      return rows[0] && toEvent(rows[0]);
    } catch (error) {
      rethrowDuplicate(error);
    }
  }

  /**
   * Take `seats` in one atomic, conditional UPDATE: it only succeeds while the
   * event is live, has not started and still has that many seats. No
   * read-then-write, so concurrent buyers can never oversell.
   */
  async takeSeats(id: number, seats: number, now: Date): Promise<Event | undefined> {
    const { rows } = await this.db.query<EventRow>(
      `UPDATE events
          SET seats_available = seats_available - $2, updated_at = $3
        WHERE id = $1 AND withdrawn_at IS NULL AND starts_at > $3 AND seats_available >= $2
        RETURNING *`,
      [id, seats, now],
    );
    return rows[0] && toEvent(rows[0]);
  }

  async returnSeats(id: number, seats: number, now: Date): Promise<void> {
    await this.db.query(
      "UPDATE events SET seats_available = seats_available + $2, updated_at = $3 WHERE id = $1",
      [id, seats, now],
    );
  }

  /** Grow a live, not-yet-started event by `seats` (capacity too). */
  async addSeats(id: number, seats: number, now: Date): Promise<Event | undefined> {
    const { rows } = await this.db.query<EventRow>(
      `UPDATE events
          SET seats_available = seats_available + $2, capacity = capacity + $2, updated_at = $3
        WHERE id = $1 AND withdrawn_at IS NULL AND starts_at > $3
        RETURNING *`,
      [id, seats, now],
    );
    return rows[0] && toEvent(rows[0]);
  }

  async countAll(): Promise<number> {
    const { rows } = await this.db.query<{ n: number }>("SELECT COUNT(*) AS n FROM events");
    return rows[0]?.n ?? 0;
  }

  async withdraw(id: number, at: Date): Promise<void> {
    await this.db.query("UPDATE events SET withdrawn_at = $2, updated_at = $2 WHERE id = $1", [id, at]);
  }
}
