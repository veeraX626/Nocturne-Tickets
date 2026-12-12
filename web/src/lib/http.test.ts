import { http as mock, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { createHttp, ProblemError } from "./http";

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const problem = (status: number, slug: string, detail: string, extra: object = {}) =>
  HttpResponse.json(
    { type: `urn:nocturne:problem:${slug}`, title: "x", status, detail, ...extra },
    { status, headers: { "content-type": "application/problem+json" } },
  );

function client(token: string | null = "tok-123") {
  const onExpired = vi.fn();
  return { api: createHttp({ token: () => token, onExpired }, "http://api.test/api"), onExpired };
}

describe("createHttp", () => {
  it("sends the bearer token and parses JSON", async () => {
    server.use(
      mock.get("http://api.test/api/events", ({ request }) =>
        HttpResponse.json({ auth: request.headers.get("authorization") }),
      ),
    );

    await expect(client().api.get("/events")).resolves.toEqual({ auth: "Bearer tok-123" });
  });

  it("adds query parameters, repeating list values", async () => {
    server.use(
      mock.get("http://api.test/api/events/search", ({ request }) =>
        HttpResponse.json(new URL(request.url).search),
      ),
    );
    const query = new URLSearchParams([
      ["category", "concert"],
      ["category", "sports"],
    ]);

    await expect(client().api.get("/events/search", query)).resolves.toBe(
      "?category=concert&category=sports",
    );
  });

  it("posts JSON bodies", async () => {
    server.use(
      mock.post("http://api.test/api/events/7/book", async ({ request }) =>
        HttpResponse.json(await request.json(), { status: 201 }),
      ),
    );

    await expect(client().api.post("/events/7/book", { tickets: 2 })).resolves.toEqual({
      tickets: 2,
    });
  });

  it("returns undefined for 204 No Content", async () => {
    server.use(mock.delete("http://api.test/api/events/7", () => new HttpResponse(null, { status: 204 })));

    await expect(client().api.del("/events/7")).resolves.toBeUndefined();
  });

  it("turns a problem document into a ProblemError", async () => {
    server.use(
      mock.post("http://api.test/api/events/7/book", () =>
        problem(409, "not-enough-seats", "Only 3 seats are left for RAGA-01.", {
          seats_available: 3,
        }),
      ),
    );

    const error = await client()
      .api.post("/events/7/book", { tickets: 9 })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ProblemError);
    expect(error).toMatchObject({
      status: 409,
      slug: "not-enough-seats",
      message: "Only 3 seats are left for RAGA-01.",
      extras: { seats_available: 3 },
    });
  });

  it("collects field errors from validation problems", async () => {
    server.use(
      mock.post("http://api.test/api/auth/register", () =>
        problem(422, "invalid-request", "password: too short", {
          errors: [
            { field: "password", message: "String should have at least 8 characters" },
            { field: "email", message: "value is not a valid email address" },
          ],
        }),
      ),
    );

    const error = (await client()
      .api.post("/auth/register", {})
      .catch((e: unknown) => e)) as ProblemError;

    expect(error.fieldErrors).toEqual({
      password: "String should have at least 8 characters",
      email: "value is not a valid email address",
    });
  });

  it("reports an expired session on 401 when a token was sent", async () => {
    server.use(
      mock.get("http://api.test/api/bookings/me", () =>
        problem(401, "unauthenticated", "Your session has expired."),
      ),
    );
    const { api, onExpired } = client();

    await expect(api.get("/bookings/me")).rejects.toBeInstanceOf(ProblemError);
    expect(onExpired).toHaveBeenCalledOnce();
  });

  it("does not report expiry for a failed sign-in (no token sent)", async () => {
    server.use(
      mock.post("http://api.test/api/auth/login", () =>
        problem(401, "unauthenticated", "Email or password is incorrect."),
      ),
    );
    const { api, onExpired } = client(null);

    await expect(api.post("/auth/login", {})).rejects.toThrow("Email or password is incorrect.");
    expect(onExpired).not.toHaveBeenCalled();
  });

  it("explains when the server cannot be reached", async () => {
    server.use(mock.get("http://api.test/api/events", () => HttpResponse.error()));

    await expect(client().api.get("/events")).rejects.toMatchObject({
      status: 0,
      slug: "network",
    });
  });

  it("copes with a non-JSON error page", async () => {
    server.use(
      mock.get("http://api.test/api/events", () =>
        new HttpResponse("<h1>Bad gateway</h1>", { status: 502 }),
      ),
    );

    await expect(client().api.get("/events")).rejects.toMatchObject({ status: 502 });
  });
});
