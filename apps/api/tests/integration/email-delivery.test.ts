import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { FixedClock } from "../../src/domain/clock.js";
import { createEvent, registerGuest, signInAdmin, type Session } from "../support/factories.js";
import { RecordingSender } from "../support/email.js";
import { resetDatabase, startHarness } from "../support/harness.js";

const clock = new FixedClock("2027-01-01T10:00:00Z");
const sender = new RecordingSender();
const harness = startHarness({ clock, emailSender: sender }, { JWT_EXPIRES_IN: "365d", EMAIL_MAX_ATTEMPTS: "3" });
const app = harness.app;
const dispatcher = harness.container.emailDispatcher;
afterAll(() => harness.close());

let admin: Session;
let guest: Session;
beforeEach(async () => {
  clock.set("2027-01-01T10:00:00Z");
  await resetDatabase(harness.pool);
  admin = await signInAdmin(app, harness.pool);
  guest = await registerGuest(app);
  sender.sent = [];
  sender.failWith = null;
  sender.delayMs = 0;
});

const outbox = async () =>
  (
    await harness.pool.query<{ id: number; to_address: string; status: string; attempts: number; next_attempt_at: Date; last_error: string | null; message_id: string | null; sent_at: Date | null }>(
      "SELECT * FROM email_outbox ORDER BY id",
    )
  ).rows;
const guestEmail = async () => (await outbox()).find((e) => e.to_address === guest.user.email)!;

describe("the email dispatcher", () => {
  it("sends queued emails and records the message id", async () => {
    const result = await dispatcher.dispatch();
    expect(result).toEqual({ sent: 2, retried: 0, failed: 0 });
    expect(sender.sent.map((e) => e.to.address).sort()).toEqual([admin.user.email, guest.user.email].sort());
    const welcome = sender.sent.find((e) => e.to.address === guest.user.email)!;
    expect(welcome).toMatchObject({ to: { name: "Mira Kapoor" }, subject: "Welcome to Nocturne, Mira" });
    expect(welcome.html).toMatch(/^<!doctype html>/i);
    expect(welcome.headers).toMatchObject({ "X-Nocturne-Email": String((await guestEmail()).id) });

    const row = await guestEmail();
    expect(row).toMatchObject({ status: "sent", attempts: 1, last_error: null });
    expect(row.message_id).toMatch(/^<test-\d+@nocturne\.test>$/);
    expect(row.sent_at).toEqual(clock.now());

    expect(await dispatcher.dispatch()).toEqual({ sent: 0, retried: 0, failed: 0 });
    expect(sender.sent).toHaveLength(2);
  });

  it("retries a failed send later, backing off, and gives up after the last attempt", async () => {
    sender.failWith = "421 Service not available";
    expect(await dispatcher.dispatch()).toEqual({ sent: 0, retried: 2, failed: 0 });
    let row = await guestEmail();
    expect(row).toMatchObject({ status: "queued", attempts: 1, last_error: "421 Service not available" });
    expect(row.next_attempt_at).toEqual(new Date("2027-01-01T10:00:30Z"));

    expect(await dispatcher.dispatch()).toEqual({ sent: 0, retried: 0, failed: 0 }); // not due yet
    clock.advance(30_000);
    await dispatcher.dispatch();
    row = await guestEmail();
    expect(row).toMatchObject({ status: "queued", attempts: 2 });
    expect(row.next_attempt_at).toEqual(new Date("2027-01-01T10:01:30Z")); // a minute after the second try

    clock.advance(60_000);
    expect(await dispatcher.dispatch()).toEqual({ sent: 0, retried: 0, failed: 2 });
    expect(await guestEmail()).toMatchObject({ status: "failed", attempts: 3, last_error: "421 Service not available" });

    clock.advance(3_600_000);
    sender.failWith = null;
    expect(await dispatcher.dispatch()).toEqual({ sent: 0, retried: 0, failed: 0 }); // failed ones stay failed
  });

  it("sends each email once even when two dispatchers run at the same time", async () => {
    sender.delayMs = 50;
    const [a, b] = await Promise.all([dispatcher.dispatch(), dispatcher.dispatch()]);
    expect(a.sent + b.sent).toBe(2);
    expect(sender.sent).toHaveLength(2);
  });

  it("takes back an email whose sender died mid-send once its lease runs out", async () => {
    await harness.pool.query("UPDATE email_outbox SET status = 'sending', attempts = 1, locked_until = $1", [new Date("2027-01-01T10:01:00Z")]);
    expect((await dispatcher.dispatch()).sent).toBe(0);
    clock.advance(61_000);
    expect((await dispatcher.dispatch()).sent).toBe(2);
    expect(await guestEmail()).toMatchObject({ status: "sent", attempts: 2 });
  });

  it("delivers the emails a booking produces", async () => {
    const event = await createEvent(app, admin, { price: 0, name: "Full Moon over the Rann" });
    await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 2 });
    await dispatcher.dispatch();
    expect(sender.sent.map((e) => e.subject)).toContainEqual(expect.stringMatching(/^Your tickets for Full Moon over the Rann · [A-Z2-9]{4}-[A-Z2-9]{4}$/));
  });
});

describe("the box office's view of the outbox", () => {
  it("lists emails newest first, filters by status and pages", async () => {
    sender.failWith = "boom";
    clock.advance(1000);
    await registerGuest(app, "Arjun Rao");
    await dispatcher.dispatch();

    const all = await request(app).get("/api/emails").set(admin.auth);
    expect(all.status).toBe(200);
    expect(all.body.total).toBe(3);
    expect(all.body.items[0]).toMatchObject({ kind: "welcome", to_name: "Arjun Rao", status: "queued", attempts: 1, last_error: "boom" });
    expect(all.body.items[0]).not.toHaveProperty("html_body");

    const page = await request(app).get("/api/emails?limit=1&offset=1").set(admin.auth);
    expect(page.body).toMatchObject({ total: 3, limit: 1, offset: 1 });
    expect(page.body.items).toHaveLength(1);

    expect((await request(app).get("/api/emails?status=sent").set(admin.auth)).body.total).toBe(0);
    expect((await request(app).get("/api/emails?status=lost").set(admin.auth)).status).toBe(422);
  });

  it("shows one email in full, as it was written", async () => {
    const { id } = await guestEmail();
    const response = await request(app).get(`/api/emails/${id}`).set(admin.auth);
    expect(response.body).toMatchObject({ id, subject: "Welcome to Nocturne, Mira", to_address: guest.user.email });
    expect(response.body.text_body).toContain("Hello Mira Kapoor");
    expect(response.body.html_body).toMatch(/^<!doctype html>/i);
    expect((await request(app).get("/api/emails/999999").set(admin.auth)).status).toBe(404);
  });

  it("sends a failed email again on request", async () => {
    await harness.pool.query("UPDATE email_outbox SET status = 'failed', attempts = 3, last_error = 'gave up'");
    const { id } = await guestEmail();
    const retried = await request(app).post(`/api/emails/${id}/retry`).set(admin.auth);
    expect(retried.status).toBe(200);
    expect(retried.body).toMatchObject({ id, status: "queued", attempts: 0, last_error: null });
    await dispatcher.dispatch();
    expect(await guestEmail()).toMatchObject({ status: "sent" });

    const again = await request(app).post(`/api/emails/${id}/retry`).set(admin.auth);
    expect(again.status).toBe(409);
    expect(again.body.type).toBe("urn:nocturne:problem:email-not-failed");
  });

  it("is for the box office only", async () => {
    expect((await request(app).get("/api/emails").set(guest.auth)).status).toBe(403);
    expect((await request(app).post("/api/emails/1/retry").set(guest.auth)).status).toBe(403);
    expect((await request(app).get("/api/emails")).status).toBe(401);
  });
});
