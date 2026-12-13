import { Router } from "express";
import type pg from "pg";

import { problems } from "../../domain/errors.js";

/** Liveness plus a database round trip, for load balancers and compose health checks. */
export function healthRoutes(pool: pg.Pool): Router {
  const router = Router();
  router.get(["/health", "/healthz"], async (_request, response) => {
    try {
      await pool.query("SELECT 1");
    } catch {
      throw problems.unavailable("database-unreachable", "The API is up but cannot reach its database.");
    }
    response.json({ status: "ok", database: "reachable" });
  });
  return router;
}
