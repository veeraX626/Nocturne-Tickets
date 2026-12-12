/**
 * The Express application: middleware, routes and error handling, built from
 * a Container so tests can run the real thing against fakes.
 */
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";

import type { Container } from "../container.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { authRoutes } from "./routes/auth.js";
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
  app.use(express.json({ limit: "100kb" }));

  app.use("/api", healthRoutes(container.pool));
  app.use("/api/auth", authRoutes(container.auth));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
