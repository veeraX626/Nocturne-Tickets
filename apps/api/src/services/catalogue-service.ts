/** Use cases for the programme of events. Knows nothing about HTTP. */
import type { Clock } from "../domain/clock.js";
import { problems } from "../domain/errors.js";
import type { Event, EventDraft, SearchCriteria } from "../domain/event.js";
import { DuplicateError, type Repositories, type UnitOfWork } from "../repositories/ports.js";

/**
 * Called inside the withdrawal transaction, so other modules (bookings,
 * payments) can react without the catalogue knowing they exist.
 */
export type WithdrawalListener = (repos: Repositories, event: Event, now: Date) => Promise<void>;
/** Called once the withdrawal has committed: for slow, outside work such as refunds. */
export type WithdrawnListener = (event: Event) => Promise<void>;

const codeTaken = (code: string) => problems.conflict("event-code-taken", `Event code "${code}" is already in use.`);

export class CatalogueService {
  private readonly listeners: WithdrawalListener[] = [];
  private readonly afterListeners: WithdrawnListener[] = [];

  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  onWithdraw(listener: WithdrawalListener): void {
    this.listeners.push(listener);
  }

  afterWithdraw(listener: WithdrawnListener): void {
    this.afterListeners.push(listener);
  }

  async get(id: number): Promise<Event> {
    const event = await this.uow.repos.events.findLive(id);
    if (!event) throw problems.notFound(`There is no event with id ${id}.`);
    return event;
  }

  programme(includePast = false): Promise<Event[]> {
    return this.uow.repos.events.listLive({ includePast, now: this.clock.now() });
  }

  search(criteria: SearchCriteria): Promise<Event[]> {
    return this.uow.repos.events.search(criteria, this.clock.now());
  }

  async schedule(draft: EventDraft): Promise<Event> {
    this.refusePastStart(draft.startsAt);
    try {
      return await this.uow.repos.events.insert(draft);
    } catch (error) {
      if (error instanceof DuplicateError) throw codeTaken(draft.code);
      throw error;
    }
  }

  /** PUT semantics for the descriptive fields; seats only move through bookings and add-seats. */
  async replaceDetails(id: number, draft: EventDraft): Promise<Event> {
    const current = await this.get(id);
    if (draft.startsAt.getTime() !== current.startsAt.getTime()) this.refusePastStart(draft.startsAt);
    try {
      const updated = await this.uow.repos.events.updateDetails(id, draft, this.clock.now());
      if (!updated) throw problems.notFound(`There is no event with id ${id}.`);
      return updated;
    } catch (error) {
      if (error instanceof DuplicateError) throw codeTaken(draft.code);
      throw error;
    }
  }

  /** Take the event off the programme; listeners settle its bookings in the same transaction. */
  async withdraw(id: number): Promise<void> {
    const event = await this.uow.transaction(async (repos) => {
      const live = await repos.events.lockLive(id);
      if (!live) throw problems.notFound(`There is no event with id ${id}.`);
      const now = this.clock.now();
      await repos.events.withdraw(id, now);
      for (const listener of this.listeners) await listener(repos, live, now);
      return live;
    });
    for (const listener of this.afterListeners) await listener(event);
  }

  private refusePastStart(startsAt: Date): void {
    if (startsAt.getTime() <= this.clock.now().getTime()) {
      throw problems.invalid("An event has to start in the future.", [], "starts-in-the-past");
    }
  }
}
