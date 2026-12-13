import type pg from "pg";

import { withTransaction, type Queryable } from "../../db/pool.js";
import type { Repositories, UnitOfWork } from "../ports.js";
import { PgBookingRepository } from "./booking-repository.js";
import { PgEventRepository } from "./event-repository.js";
import { PgIdempotencyRepository } from "./idempotency-repository.js";
import { PgEmailOutboxRepository, PgNotificationRepository } from "./notification-repository.js";
import { PgPaymentRepository } from "./payment-repository.js";
import { PgTicketRepository } from "./ticket-repository.js";
import { PgLoginFailureRepository } from "./login-failure-repository.js";
import { PgUserRepository } from "./user-repository.js";

function bind(db: Queryable): Repositories {
  return {
    users: new PgUserRepository(db),
    loginFailures: new PgLoginFailureRepository(db),
    events: new PgEventRepository(db),
    bookings: new PgBookingRepository(db),
    payments: new PgPaymentRepository(db),
    idempotency: new PgIdempotencyRepository(db),
    notifications: new PgNotificationRepository(db),
    emails: new PgEmailOutboxRepository(db),
    tickets: new PgTicketRepository(db),
  };
}

export class PgUnitOfWork implements UnitOfWork {
  readonly repos: Repositories;

  constructor(private readonly pool: pg.Pool) {
    this.repos = bind(pool);
  }

  transaction<T>(work: (repos: Repositories) => Promise<T>): Promise<T> {
    return withTransaction(this.pool, (client) => work(bind(client)));
  }
}
