import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { FixedClock } from "../../src/domain/clock.js";
import { DEMO_PROGRAMME, seed } from "../../src/services/seed.js";
import { resetDatabase, startHarness } from "../support/harness.js";

const clock = new FixedClock("2027-01-01T10:00:00Z");
const harness = startHarness({ clock }, { JWT_EXPIRES_IN: "365d" });
afterAll(() => harness.close());
beforeEach(() => resetDatabase(harness.pool));

const admin = { email: "Host@Nocturne.app", password: "Backstage#2026", fullName: "House Manager" };

describe("seeding", () => {
  it("creates the house admin and the demo programme in an empty database", async () => {
    const result = await seed(harness.container, admin);
    expect(result).toEqual({ admin: "host@nocturne.app", eventsAdded: DEMO_PROGRAMME.length });

    const login = await request(harness.app).post("/api/auth/login").send({ email: admin.email, password: admin.password });
    expect(login.status).toBe(200);
    expect(login.body.user.is_admin).toBe(true);

    const events = await request(harness.app).get("/api/events").set("Authorization", `Bearer ${login.body.access_token}`);
    expect(events.body).toHaveLength(DEMO_PROGRAMME.length);
    expect(events.body.map((e: { code: string }) => e.code)).toContain("RAGA-MID");
    for (const event of events.body) expect(new Date(event.starts_at).getTime()).toBeGreaterThan(clock.now().getTime());
  });

  it("dates the demo programme from today, in Indian time", async () => {
    await seed(harness.container, admin);
    const { rows } = await harness.pool.query("SELECT starts_at FROM events WHERE code = 'RAGA-MID'");
    // Three days ahead at 22:30 IST.
    expect(rows[0].starts_at.toISOString()).toBe("2027-01-04T17:00:00.000Z");
  });

  it("can run again without duplicating anything, and brings the admin back in line", async () => {
    await seed(harness.container, admin);
    await harness.pool.query("UPDATE users SET role = 'customer'");
    const again = await seed(harness.container, { ...admin, password: "New-Password#1" });
    expect(again.eventsAdded).toBe(0);
    const { rows } = await harness.pool.query("SELECT role FROM users");
    expect(rows).toEqual([{ role: "admin" }]);
    const login = await request(harness.app).post("/api/auth/login").send({ email: admin.email, password: "New-Password#1" });
    expect(login.status).toBe(200);
  });

  it("leaves a catalogue that already has events alone", async () => {
    await harness.pool.query(
      `INSERT INTO events (code, name, venue, category, starts_at, price_paise, seats_available, capacity)
       VALUES ('OWN-1', 'Own', 'Here', 'concert', now() + interval '1 day', 100, 1, 1)`,
    );
    expect((await seed(harness.container, admin)).eventsAdded).toBe(0);
  });

  it("skips the admin when none is configured", async () => {
    const result = await seed(harness.container, undefined);
    expect(result.admin).toBeNull();
  });
});
