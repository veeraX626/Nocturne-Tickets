export const CATEGORIES = ["concert", "conference", "sports", "theatre", "workshop", "festival"] as const;
export type Category = (typeof CATEGORIES)[number];

export interface Event {
  id: number;
  code: string;
  name: string;
  venue: string;
  category: Category;
  description: string;
  startsAt: Date;
  pricePaise: number;
  seatsAvailable: number;
  capacity: number;
  createdAt: Date;
  updatedAt: Date;
  withdrawnAt: Date | null;
}

/** What an admin supplies to schedule an event or rewrite its details. */
export interface EventDraft {
  code: string;
  name: string;
  venue: string;
  category: Category;
  description: string;
  startsAt: Date;
  pricePaise: number;
  seatsAvailable: number;
}

export const hasStarted = (event: Pick<Event, "startsAt">, now: Date): boolean =>
  event.startsAt.getTime() <= now.getTime();

/** Filters for searching the programme. Everything is optional and combines with AND. */
export interface SearchCriteria {
  q?: string | undefined;
  name?: string | undefined;
  venue?: string | undefined;
  categories: Category[];
  /** Inclusive lower bound on the start time. */
  from?: Date | undefined;
  /** Exclusive upper bound on the start time. */
  until?: Date | undefined;
  minPricePaise?: number | undefined;
  maxPricePaise?: number | undefined;
}
