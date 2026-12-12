/**
 * The Express application: middleware, routes and error handling, built from
 * a Container so tests can run the real thing against fakes.
 */
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";

import type { Container } from "../container.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { authenticate, authorize } from "./middleware/authenticate.js";
import { authRoutes } from "./routes/auth.js";
import { bookingRoutes, eventBookingRoutes } from "./routes/bookings.js";
import { eventRoutes } from "./routes/events.js";
import { emailRoutes } from "./routes/emails.js";
import { notificationRoutes } from "./routes/notifications.js";
import { paymentRoutes, webhookHandler } from "./routes/payments.js";
import { healthRoutes } from "./routes/health.js";

function trustProxySetting(raw: string): boolean | number | string {
  if (raw === "true") return true;
  if (raw === "false") return false;
  return /^\d+$/.test(raw) ? Number(raw) : raw;
}

export function createApp(container: Container): Express {
  const { config } = container;
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", trustProxySetting(config.trustProxy));

  app.use(
    helmet({
      frameguard: { action: "deny" },
      referrerPolicy: { policy: "no-referrer" },
      crossOriginResourcePolicy: { policy: "same-site" },
    }),
  );
  app.use(
    cors({
      origin: config.corsOrigins,
      methods: ["GET", "POST", "PUT", "DELETE"],
      allowedHeaders: ["Authorization", "Content-Type", "Idempotency-Key"],
      exposedHeaders: ["Location", "Retry-After", "Idempotent-Replayed"],
      maxAge: 600,
    }),
  );
  // Gateway webhooks are verified against their exact bytes, so they skip JSON parsing.
  app.post(
    "/api/payments/webhooks/:gateway",
    express.raw({ type: "*/*", limit: "1mb" }),
    webhookHandler(container.payments),
  );
  app.use(express.json({ limit: "100kb" }));

  app.use("/api", healthRoutes(container.pool));
  app.use("/api/auth", authRoutes(container.auth));

  // Everything below needs a signed-in caller.
  const signedIn = authenticate(container.auth);
  app.use("/api/events", signedIn, eventRoutes(container.catalogue, eventBookingRoutes(container.bookings, container.clock, container.uow.repos.idempotency)));
  app.use("/api/bookings", signedIn, bookingRoutes(container.bookings, container.clock));
  app.use("/api/notifications", signedIn, notificationRoutes(container.notifications));
  app.use("/api/emails", signedIn, authorize("admin"), emailRoutes(container.uow.repos.emails, container.clock));
  app.use("/api/payments", signedIn, paymentRoutes(container.payments, container.clock, container.uow.repos.idempotency));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
