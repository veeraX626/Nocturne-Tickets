import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";

import { startHarness } from "../support/harness.js";

const harness = startHarness();
afterAll(() => harness.close());

describe("the service shell", () => {
  it("reports healthy after a database round trip", async () => {
    const response = await request(harness.app).get("/api/health");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok", database: "reachable" });
  });

  it("reports 503 when the database cannot be reached", async () => {
    const broken = startHarness({}, { DATABASE_URL: "postgresql://nobody:nothing@127.0.0.1:1/none" });
    try {
      const response = await request(broken.app).get("/api/health");
      expect(response.status).toBe(503);
      expect(response.body.type).toBe("urn:nocturne:problem:database-unreachable");
    } finally {
      await broken.close();
    }
  });

  it("answers unknown routes with a problem document", async () => {
    const response = await request(harness.app).get("/api/nowhere");
    expect(response.status).toBe(404);
    expect(response.headers["content-type"]).toMatch(/application\/problem\+json/);
    expect(response.body).toMatchObject({
      type: "urn:nocturne:problem:not-found",
      title: "Not Found",
      status: 404,
    });
    expect(response.body.detail).toEqual(expect.any(String));
  });

  it("rejects malformed JSON with 400", async () => {
    const response = await request(harness.app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send("{not json");
    expect(response.status).toBe(400);
    expect(response.body.type).toBe("urn:nocturne:problem:malformed-json");
  });

  it("sends defensive security headers and hides the framework", async () => {
    const response = await request(harness.app).get("/api/health");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["x-frame-options"]).toBe("DENY");
    expect(response.headers["referrer-policy"]).toBe("no-referrer");
    expect(response.headers["x-powered-by"]).toBeUndefined();
  });

  it("lets the configured web origin call the API and nobody else", async () => {
    const allowed = await request(harness.app).get("/api/health").set("Origin", "http://localhost:5174");
    expect(allowed.headers["access-control-allow-origin"]).toBe("http://localhost:5174");
    const other = await request(harness.app).get("/api/health").set("Origin", "https://evil.example");
    expect(other.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
