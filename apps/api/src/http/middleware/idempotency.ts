/**
 * Idempotency-Key support for unsafe requests (booking, paying).
 *
 * The first request with a key claims it and its response is stored before
 * it is sent. A retry with the same key and the same request replays that
 * response with Idempotent-Replayed: true; the same key for a different
 * request is refused; a retry while the first is still running gets 409.
 * Server errors (5xx) are not stored, so the client may simply retry.
 */
import { createHash } from "node:crypto";

import type { RequestHandler } from "express";

import type { Clock } from "../../domain/clock.js";
import { problems } from "../../domain/errors.js";
import type { IdempotencyRepository } from "../../repositories/ports.js";
import { currentUser } from "./authenticate.js";

const KEEP_FOR_MS = 24 * 3600_000;

export function idempotent(store: IdempotencyRepository, clock: Clock): RequestHandler {
  return async (request, response, next) => {
    const key = request.get("idempotency-key");
    if (key === undefined) return next();
    if (!/^[\x21-\x7e]{1,255}$/.test(key)) {
      throw problems.invalid("Idempotency-Key must be 1 to 255 visible ASCII characters.", [
        { field: "Idempotency-Key", message: "must be 1 to 255 visible ASCII characters" },
      ]);
    }

    const user = currentUser(response);
    const now = clock.now();
    const hash = createHash("sha256")
      .update(`${request.method} ${request.originalUrl}\n${JSON.stringify(request.body ?? null)}`)
      .digest("hex");

    await store.forgetOlderThan(user.id, new Date(now.getTime() - KEEP_FOR_MS));
    if (!(await store.claim(user.id, key, hash, now))) {
      const earlier = await store.find(user.id, key);
      if (earlier && earlier.requestHash !== hash) {
        throw problems.invalid("This Idempotency-Key was already used for a different request.", [], "idempotency-key-reused");
      }
      if (!earlier || earlier.statusCode === null) {
        throw problems.conflict("idempotency-in-progress", "A request with this Idempotency-Key is still being handled. Try again shortly.");
      }
      response.set("Idempotent-Replayed", "true");
      if (earlier.location) response.location(earlier.location);
      if (earlier.contentType) response.type(earlier.contentType);
      response.status(earlier.statusCode).send(earlier.body ?? "");
      return;
    }

    // Store the response first, then send it, so an immediate retry finds it.
    const send = response.send.bind(response);
    response.send = ((body?: unknown) => {
      const text = typeof body === "string" ? body : Buffer.isBuffer(body) ? body.toString("utf8") : JSON.stringify(body ?? "");
      const saving =
        response.statusCode >= 500
          ? store.release(user.id, key)
          : store.complete(
              user.id,
              key,
              {
                statusCode: response.statusCode,
                contentType: String(response.get("content-type") ?? "application/json"),
                location: response.get("location") ?? null,
                body: text,
              },
              clock.now(),
            );
      saving
        .catch((error: Error) => console.error("[idempotency] could not store a response:", error.message))
        .finally(() => send(text));
      return response;
    }) as typeof response.send;
    next();
  };
}
