import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { FixedClock } from "../../src/domain/clock.js";
import { bookAndPay, createEvent, registerGuest, signInAdmin, TEST_CARD, type Session } from "../support/factories.js";
import { resetDatabase, startHarness } from "../support/harness.js";

const clock = new FixedClock("2027-01-01T10:00:00Z");
const harness = startHarness({ clock }, { JWT_EXPIRES_IN: "365d", PUBLIC_WEB_URL: "https://nocturne.test" });
const app = harness.app;
afterAll(() => harness.close());

let admin: Session;
let guest: Session;
beforeEach(async () => {
  clock.set("2027-01-01T10:00:00Z");
  await resetDatabase(harness.pool);
  admin = await signInAdmin(app, harness.pool);
  guest = await registerGuest(app);
});

interface Note {
  id: number;
  kind: string;
  title: string;
  body: string;
  booking_id: number | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
}
const inbox = async (who: Session, query = "") => {
  const response = await request(app).get(`/api/notifications${query}`).set(who.auth);
  expect(response.status).toBe(200);
  return response.body as { items: Note[]; unread: number };
};
const kinds = async (who: Session) => (await inbox(who)).items.map((n) => n.kind);
const emailsTo = async (who: Session) =>
  (
    await harness.pool.query<{ kind: string; subject: string; text_body: string; html_body: string; status: string; to_name: string }>(
      "SELECT kind, subject, text_body, html_body, status, to_name FROM email_outbox WHERE to_address = $1 ORDER BY id",
      [who.user.email],
    )
  ).rows;

describe("notifications for the moments that matter", () => {
  it("welcomes a new guest in the app and by email", async () => {
    expect(await kinds(guest)).toEqual(["welcome"]);
    const [email] = await emailsTo(guest);
    expect(email).toMatchObject({ kind: "welcome", status: "queued", to_name: "Mira Kapoor" });
    expect(email!.subject).toBe("Welcome to Nocturne, Mira");
  });

  it("confirms a free booking at once", async () => {
    const event = await createEvent(app, admin, { price: 0, name: "Full Moon over the Rann" });
    const booking = (await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 2 })).body;
    const [latest] = (await inbox(guest)).items;
    expect(latest).toMatchObject({ kind: "booking_confirmed", booking_id: booking.id, link: "/tickets", read_at: null });
    expect(latest!.title).toBe(`Booking ${booking.reference} confirmed`);
    expect((await emailsTo(guest)).map((e) => e.kind)).toEqual(["welcome", "booking_confirmed"]);
  });

  it("confirms a priced booking only once it is paid, naming the card", async () => {
    const event = await createEvent(app, admin, { price: 1250 });
    const held = (await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 2 })).body;
    expect(await kinds(guest)).toEqual(["welcome"]);

    await request(app).post(`/api/payments/${held.payment.id}/confirm`).set(guest.auth).send({ card: TEST_CARD });
    expect(await kinds(guest)).toEqual(["booking_confirmed", "welcome"]);
    const confirmation = (await emailsTo(guest)).find((e) => e.kind === "booking_confirmed")!;
    expect(confirmation.subject).toBe(`Your tickets for Ragas After Midnight · ${held.reference}`);
    expect(confirmation.text_body).toContain("Visa •••• 4242");
    expect(confirmation.text_body).toContain("₹2,500");
    expect(confirmation.text_body).toContain("https://nocturne.test/tickets");
  });

  it("says when a hold runs out", async () => {
    const event = await createEvent(app, admin, { price: 500 });
    await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 1 });
    clock.advance(11 * 60_000);
    await harness.container.sweeper.sweep();
    expect((await inbox(guest)).items[0]).toMatchObject({ kind: "hold_expired", title: "Your hold on Ragas After Midnight ran out" });
    expect((await emailsTo(guest)).at(-1)!.kind).toBe("hold_expired");
  });

  it("confirms a cancellation and, separately, the refund", async () => {
    const event = await createEvent(app, admin, { price: 1250 });
    const booking = await bookAndPay(app, guest, event.id, 2);
    await request(app).post(`/api/bookings/${booking.id}/cancel`).set(guest.auth);

    const items = (await inbox(guest)).items;
    expect(items.map((n) => n.kind)).toEqual(["refund_issued", "booking_cancelled", "booking_confirmed", "welcome"]);
    expect(items[1]!.body).toContain("₹2,500 is being refunded to Visa •••• 4242");
    expect(items[0]!.title).toBe("Refund of ₹2,500 sent");
    expect((await emailsTo(guest)).map((e) => e.kind)).toEqual(["welcome", "booking_confirmed", "booking_cancelled", "refund_issued"]);
  });

  it("cancelling an unpaid hold says nothing was charged, and sends no refund note", async () => {
    const event = await createEvent(app, admin, { price: 1250 });
    const held = (await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 1 })).body;
    await request(app).post(`/api/bookings/${held.id}/cancel`).set(guest.auth);
    const [latest] = (await inbox(guest)).items;
    expect(latest!.kind).toBe("booking_cancelled");
    expect(latest!.body).toMatch(/nothing was charged/i);
    expect(await kinds(guest)).not.toContain("refund_issued");
  });

  it("tells every guest with a live booking when the organiser withdraws the event", async () => {
    const event = await createEvent(app, admin, { price: 1250, name: "Monsoon Jazz Sessions" });
    const other = await registerGuest(app, "Arjun Rao");
    await bookAndPay(app, guest, event.id, 2);
    await request(app).post(`/api/events/${event.id}/book`).set(other.auth).send({ tickets: 1 }); // an unpaid hold

    expect((await request(app).delete(`/api/events/${event.id}`).set(admin.auth)).status).toBe(204);

    const mine = (await inbox(guest)).items.map((n) => n.kind);
    expect(mine.slice(0, 2).sort()).toEqual(["event_withdrawn", "refund_issued"]);
    const theirs = (await inbox(other)).items;
    expect(theirs[0]).toMatchObject({ kind: "event_withdrawn", title: "Monsoon Jazz Sessions has been cancelled" });
    expect(theirs[0]!.body).toMatch(/nothing was charged/i);
  });

  it("never notifies anyone twice about the same thing", async () => {
    const event = await createEvent(app, admin, { price: 0 });
    const booking = (await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 1 })).body;
    const notifier = harness.container.notifier;
    await harness.container.uow.transaction((repos) => notifier.bookingConfirmed(repos, booking.id, clock.now()));
    expect((await kinds(guest)).filter((k) => k === "booking_confirmed")).toHaveLength(1);
    expect((await emailsTo(guest)).filter((e) => e.kind === "booking_confirmed")).toHaveLength(1);
  });

  it("rolls the notification back with the change that caused it", async () => {
    const event = await createEvent(app, admin, { price: 0, seats_available: 1 });
    const refused = await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 2 });
    expect(refused.status).toBe(409);
    expect(await kinds(guest)).toEqual(["welcome"]);
  });
});

describe("GET /api/notifications and marking them read", () => {
  beforeEach(async () => {
    const event = await createEvent(app, admin, { price: 0 });
    for (let i = 0; i < 3; i++) {
      clock.advance(60_000);
      await request(app).post(`/api/events/${event.id}/book`).set(guest.auth).send({ tickets: 1 });
    }
  });

  it("lists my notifications newest first with the unread count", async () => {
    const { items, unread } = await inbox(guest);
    expect(items).toHaveLength(4);
    expect(unread).toBe(4);
    expect(items.map((n) => n.created_at)).toEqual([...items.map((n) => n.created_at)].sort().reverse());
    expect((await inbox(admin)).items.map((n) => n.kind)).toEqual(["welcome"]);
  });

  it("pages with limit and before", async () => {
    const first = await inbox(guest, "?limit=2");
    expect(first.items).toHaveLength(2);
    const next = await inbox(guest, `?limit=2&before=${first.items[1]!.id}`);
    expect(next.items.map((n) => n.id)).toEqual((await inbox(guest)).items.slice(2).map((n) => n.id));
    expect((await request(app).get("/api/notifications?limit=0").set(guest.auth)).status).toBe(422);
    expect((await request(app).get("/api/notifications?limit=101").set(guest.auth)).status).toBe(422);
  });

  it("gives the unread count on its own, for a badge", async () => {
    const response = await request(app).get("/api/notifications/unread-count").set(guest.auth);
    expect(response.body).toEqual({ unread: 4 });
  });

  it("marks one notification read, once, and only my own", async () => {
    const [note] = (await inbox(guest)).items;
    const read = await request(app).post(`/api/notifications/${note!.id}/read`).set(guest.auth);
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject({ id: note!.id, read_at: "2027-01-01T10:03:00.000Z" });
    clock.advance(60_000);
    expect((await request(app).post(`/api/notifications/${note!.id}/read`).set(guest.auth)).body.read_at).toBe("2027-01-01T10:03:00.000Z");
    expect((await inbox(guest)).unread).toBe(3);

    expect((await request(app).post(`/api/notifications/${note!.id}/read`).set(admin.auth)).status).toBe(404);
    expect((await request(app).post("/api/notifications/99999/read").set(guest.auth)).status).toBe(404);
    expect((await request(app).post("/api/notifications/abc/read").set(guest.auth)).status).toBe(404);
  });

  it("marks everything read at once", async () => {
    const response = await request(app).post("/api/notifications/read-all").set(guest.auth);
    expect(response.body).toEqual({ unread: 0 });
    expect((await inbox(guest)).items.every((n) => n.read_at !== null)).toBe(true);
    expect((await inbox(admin)).unread).toBe(1);
  });

  it("needs a bearer token", async () => {
    expect((await request(app).get("/api/notifications")).status).toBe(401);
    expect((await request(app).post("/api/notifications/read-all")).status).toBe(401);
  });
});
