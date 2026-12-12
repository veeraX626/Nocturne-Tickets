/**
 * The composition root: the one place concrete classes are chosen and wired
 * together. Everything else depends on interfaces handed to it from here.
 */
import type pg from "pg";
import Stripe from "stripe";

import type { Config } from "./config/env.js";
import { createPool } from "./db/pool.js";
import { SystemClock, type Clock } from "./domain/clock.js";
import type { UnitOfWork } from "./repositories/ports.js";
import { Notifier } from "./notifications/notifier.js";
import { PgUnitOfWork } from "./repositories/pg/unit-of-work.js";
import { LoginThrottle } from "./security/login-throttle.js";
import { BcryptPasswordHasher, type PasswordHasher } from "./security/password-hasher.js";
import { JwtTokenService, type TokenService } from "./security/token-service.js";
import { AuthService } from "./services/auth-service.js";
import { BookingService } from "./services/booking-service.js";
import { CatalogueService } from "./services/catalogue-service.js";
import { HoldSweeper } from "./services/hold-sweeper.js";
import { NotificationService } from "./services/notification-service.js";
import { PaymentService } from "./services/payment-service.js";
import type { PaymentGateway } from "./payments/gateway.js";
import { SandboxGateway } from "./payments/sandbox-gateway.js";
import { StripeGateway } from "./payments/stripe-gateway.js";

export interface Container {
  config: Config;
  pool: pg.Pool;
  clock: Clock;
  uow: UnitOfWork;
  hasher: PasswordHasher;
  tokens: TokenService;
  auth: AuthService;
  catalogue: CatalogueService;
  bookings: BookingService;
  payments: PaymentService;
  sweeper: HoldSweeper;
  notifier: Notifier;
  notifications: NotificationService;
  close(): Promise<void>;
}

/** Replacements for tests: a fixed clock, a scripted payment gateway... */
export interface Overrides {
  clock?: Clock;
  gateway?: PaymentGateway;
}

/** PAYMENT_GATEWAY picks the adapter; config validation guarantees Stripe's keys are present. */
function chooseGateway(config: Config): PaymentGateway {
  const { gateway, stripeSecretKey, stripeWebhookSecret, publicWebUrl } = config.payments;
  if (gateway === "stripe") {
    return new StripeGateway({ webhookSecret: stripeWebhookSecret!, publicWebUrl }, new Stripe(stripeSecretKey!));
  }
  return new SandboxGateway();
}

export function buildContainer(config: Config, overrides: Overrides = {}): Container {
  const pool = createPool(config.databaseUrl);
  const clock = overrides.clock ?? new SystemClock();
  const uow = new PgUnitOfWork(pool);
  const hasher = new BcryptPasswordHasher(config.bcryptRounds);
  const tokens = new JwtTokenService(config.jwt.secret, config.jwt.expiresInSeconds, clock);
  const throttle = new LoginThrottle(uow.repos.loginFailures, clock, config.login.attempts, config.login.windowSeconds);
  const notifier = new Notifier({ publicWebUrl: config.payments.publicWebUrl, timeZone: config.notifications.timeZone });
  const auth = new AuthService(uow, hasher, tokens, throttle, notifier, clock);
  const catalogue = new CatalogueService(uow, clock);
  const gateway = overrides.gateway ?? chooseGateway(config);
  const payments = new PaymentService(uow, gateway, clock, config.payments.currency, notifier);
  const bookings = new BookingService(uow, clock, payments, config.payments.holdMinutes, notifier);
  const sweeper = new HoldSweeper(uow, payments, clock);
  catalogue.onWithdraw(bookings.voidBookingsOf);
  catalogue.afterWithdraw(bookings.refundWithdrawn);

  return {
    config,
    pool,
    clock,
    uow,
    hasher,
    tokens,
    auth,
    catalogue,
    bookings,
    payments,
    sweeper,
    notifier,
    notifications: new NotificationService(uow, clock),
    close: async () => {
      sweeper.stop();
      await pool.end();
    },
  };
}
