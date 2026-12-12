/**
 * An in-memory stand-in for the Nocturne API, served through MSW.
 * Tests drive the real UI against it, so they exercise real HTTP calls.
 */
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";

import type { Account, Booking, EventDraft, EventItem, Guest, NotificationItem, OutboxEmail, Payment } from "@/lib/types";

import { anEvent, aPayment } from "./fixtures";

const problem = (status: number, slug: string, detail: string, extra: object = {}) =>
  HttpResponse.json(
    { type: `urn:nocturne:problem:${slug}`, title: "", status, detail, ...extra },
    { status, headers: { "content-type": "application/problem+json" } },
  );

export const GUEST: Account = { id: 1, full_name: "Mira Kapoor", email: "mira@example.com", is_admin: false };
export const ADMIN: Account = { id: 2, full_name: "House Manager", email: "host@nocturne.app", is_admin: true };

/** A booking as stored: who made it rides along, defaulting to the test guest. */
type Stored = Booking & { guest?: Guest };

interface State {
  events: EventItem[];
  bookings: Stored[];
  accounts: (Account & { password: string })[];
  requests: string[];
  /** Idempotency-Key headers the app sent, in order. */
  keys: string[];
  /** Which gateway new payments use. */
  gateway: "sandbox" | "stripe";
  /** Payments the guest has paid on the hosted checkout page. */
  paidOnStripe: number[];
  /** Notifications per account id, newest first. */
  notifications: Record<number, NotificationItem[]>;
  /** The email outbox, newest first, with bodies. */
  emails: (OutboxEmail & { text_body: string; html_body: string })[];
}

export const db: State = { events: [], bookings: [], accounts: [], requests: [], keys: [], gateway: "sandbox", paidOnStripe: [], notifications: {}, emails: [] };

export function resetDb(events: EventItem[] = []) {
  db.events = events;
  db.bookings = [];
  db.requests = [];
  db.keys = [];
  db.gateway = "sandbox";
  db.paidOnStripe = [];
  db.notifications = {};
  db.emails = [];
  db.accounts = [
    { ...GUEST, password: "opening-night" },
    { ...ADMIN, password: "Backstage#2026" },
  ];
}

const tokenFor = (account: Account) => `token-${account.id}`;

/** An outbox email as the list returns it: without its bodies. */
function summary(email: State["emails"][number]): OutboxEmail {
  const copy: Partial<State["emails"][number]> = { ...email };
  delete copy.text_body;
  delete copy.html_body;
  return copy as OutboxEmail;
}

let noteSerial = 1000;
/** Give an account a notification, as the real API does when something happens to a booking. */
export function notify(accountId: number, note: Partial<NotificationItem> & Pick<NotificationItem, "kind" | "title">) {
  const item: NotificationItem = {
    id: ++noteSerial,
    body: "",
    booking_id: null,
    link: "/tickets",
    read_at: null,
    created_at: new Date().toISOString(),
    ...note,
  };
  (db.notifications[accountId] ??= []).unshift(item);
  return item;
}

function caller(request: Request): Account | undefined {
  const id = Number(request.headers.get("authorization")?.replace("Bearer token-", ""));
  return db.accounts.find((a) => a.id === id);
}

function session(account: Account) {
  const { id, full_name, email, is_admin } = account;
  return { access_token: tokenFor(account), token_type: "bearer", expires_in: 7200, user: { id, full_name, email, is_admin } };
}

const upcoming = () =>
  db.events
    .filter((e) => new Date(e.starts_at) > new Date())
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));

export const handlers = [
  http.get("/api/notifications/unread-count", ({ request }) => {
    const account = caller(request);
    if (!account) return problem(401, "unauthenticated", "Sign in");
    return HttpResponse.json({ unread: (db.notifications[account.id] ?? []).filter((n) => !n.read_at).length });
  }),

  http.get("/api/notifications", ({ request }) => {
    const account = caller(request);
    if (!account) return problem(401, "unauthenticated", "Sign in");
    const params = new URL(request.url).searchParams;
    const limit = Number(params.get("limit") ?? 20);
    const before = params.get("before");
    const all = db.notifications[account.id] ?? [];
    const items = all.filter((n) => before === null || n.id < Number(before)).slice(0, limit);
    return HttpResponse.json({ items, unread: all.filter((n) => !n.read_at).length });
  }),

  http.post("/api/notifications/read-all", ({ request }) => {
    const account = caller(request);
    if (!account) return problem(401, "unauthenticated", "Sign in");
    for (const n of db.notifications[account.id] ?? []) n.read_at ??= new Date().toISOString();
    return HttpResponse.json({ unread: 0 });
  }),

  http.post("/api/notifications/:id/read", ({ request, params }) => {
    const account = caller(request);
    const note = account && (db.notifications[account.id] ?? []).find((n) => n.id === Number(params.id));
    if (!note) return problem(404, "not-found", "No such notification");
    note.read_at ??= new Date().toISOString();
    return HttpResponse.json(note);
  }),

  http.get("/api/emails", ({ request }) => {
    if (!caller(request)?.is_admin) return problem(403, "forbidden", "Admins only.");
    db.requests.push(new URL(request.url).search);
    const params = new URL(request.url).searchParams;
    const status = params.get("status");
    const limit = Number(params.get("limit") ?? 25);
    const offset = Number(params.get("offset") ?? 0);
    const matching = db.emails.filter((e) => !status || e.status === status);
    const items = matching.slice(offset, offset + limit).map(summary);
    return HttpResponse.json({ items, total: matching.length, limit, offset });
  }),

  http.get("/api/emails/:id", ({ request, params }) => {
    if (!caller(request)?.is_admin) return problem(403, "forbidden", "Admins only.");
    const email = db.emails.find((e) => e.id === Number(params.id));
    return email ? HttpResponse.json(email) : problem(404, "not-found", "No such email");
  }),

  http.post("/api/emails/:id/retry", ({ request, params }) => {
    if (!caller(request)?.is_admin) return problem(403, "forbidden", "Admins only.");
    const email = db.emails.find((e) => e.id === Number(params.id));
    if (!email) return problem(404, "not-found", "No such email");
    if (email.status !== "failed") return problem(409, "email-not-failed", `Email ${email.id} is ${email.status}; only failed emails can be sent again.`);
    Object.assign(email, { status: "queued", attempts: 0, last_error: null });
    return HttpResponse.json(summary(email));
  }),

  http.post("/api/auth/login", async ({ request }) => {
    const { email, password } = (await request.json()) as { email: string; password: string };
    const account = db.accounts.find((a) => a.email === email.toLowerCase() && a.password === password);
    return account ? HttpResponse.json(session(account)) : problem(401, "unauthenticated", "Email or password is incorrect.");
  }),

  http.post("/api/auth/register", async ({ request }) => {
    const body = (await request.json()) as { full_name: string; email: string; password: string };
    if (body.password.length < 8) {
      return problem(422, "invalid-request", "password: too short", {
        errors: [{ field: "password", message: "String should have at least 8 characters" }],
      });
    }
    if (db.accounts.some((a) => a.email === body.email.toLowerCase())) {
      return problem(409, "email-taken", `${body.email} is already registered. Try signing in instead.`);
    }
    const account = { id: db.accounts.length + 10, full_name: body.full_name, email: body.email, is_admin: false, password: body.password };
    db.accounts.push(account);
    return HttpResponse.json(session(account), { status: 201 });
  }),

  http.get("/api/events", ({ request }) => {
    if (!caller(request)) return problem(401, "unauthenticated", "Sign in");
    const all = new URL(request.url).searchParams.get("include_past") === "true" && caller(request)?.is_admin;
    return HttpResponse.json(all ? db.events : upcoming());
  }),

  http.get("/api/events/search", ({ request }) => {
    db.requests.push(new URL(request.url).search);
    const params = new URL(request.url).searchParams;
    const q = params.get("q")?.toLowerCase();
    const categories = params.getAll("category");
    const max = params.get("price_max");
    return HttpResponse.json(
      upcoming().filter(
        (e) =>
          (!q || `${e.name} ${e.venue} ${e.code}`.toLowerCase().includes(q)) &&
          (categories.length === 0 || categories.includes(e.category)) &&
          (max === null || e.price <= Number(max)),
      ),
    );
  }),

  http.post("/api/events/:id/book", async ({ request, params }) => {
    const account = caller(request);
    const event = db.events.find((e) => e.id === Number(params.id));
    if (!account) return problem(401, "unauthenticated", "Sign in");
    if (!event) return problem(404, "not-found", "No such event");
    const { tickets } = (await request.json()) as { tickets: number };
    if (tickets > event.seats_available) {
      return problem(409, "not-enough-seats", `Only ${event.seats_available} seats are left for ${event.code}.`, {
        seats_available: event.seats_available,
      });
    }
    const key = request.headers.get("idempotency-key");
    if (key) db.keys.push(key);
    event.seats_available -= tickets;
    const priced = event.price > 0;
    const payment: Payment | null = priced
      ? aPayment({
          gateway: db.gateway,
          amount: event.price * tickets,
          checkout_url: db.gateway === "stripe" ? "https://checkout.stripe.test/pay/cs_test_1" : null,
        })
      : null;
    const booking: Booking = {
      id: db.bookings.length + 500,
      reference: "K7QF-2MXD",
      tickets,
      unit_price: event.price,
      total_price: event.price * tickets,
      status: priced ? "pending" : "confirmed",
      booked_at: new Date().toISOString(),
      hold_expires_at: priced ? new Date(Date.now() + 10 * 60_000).toISOString() : null,
      cancelled_at: null,
      cancellable: true,
      payment,
      event: { id: event.id, code: event.code, name: event.name, venue: event.venue, category: event.category, starts_at: event.starts_at, withdrawn: false },
    };
    db.bookings.unshift(booking);
    if (!priced) notify(account.id, { kind: "booking_confirmed", title: `Booking ${booking.reference} confirmed`, booking_id: booking.id });
    return HttpResponse.json(booking, { status: 201 });
  }),

  http.get("/api/bookings/me", ({ request }) =>
    caller(request) ? HttpResponse.json(db.bookings) : problem(401, "unauthenticated", "Your session has expired."),
  ),

  http.get("/api/bookings", ({ request }) => {
    if (!caller(request)?.is_admin) return problem(403, "forbidden", "Admins only.");
    db.requests.push(new URL(request.url).search);
    const params = new URL(request.url).searchParams;
    const q = params.get("q")?.toLowerCase();
    const status = params.get("status");
    const eventId = params.get("event_id");
    const limit = Number(params.get("limit") ?? 50);
    const offset = Number(params.get("offset") ?? 0);
    const { id, full_name, email } = GUEST;
    const matching = db.bookings
      .map((b) => ({ ...b, guest: b.guest ?? { id, full_name, email } }))
      .filter(
        (b) =>
          (!q || `${b.reference} ${b.guest.full_name} ${b.guest.email}`.toLowerCase().includes(q)) &&
          (!status || b.status === status) &&
          (!eventId || b.event.id === Number(eventId)),
      );
    return HttpResponse.json({ items: matching.slice(offset, offset + limit), total: matching.length, limit, offset });
  }),

  http.post("/api/payments/:id/confirm", async ({ request, params }) => {
    const booking = db.bookings.find((b) => b.payment?.id === Number(params.id));
    if (!booking?.payment) return problem(404, "not-found", "No such payment");
    const key = request.headers.get("idempotency-key");
    if (key) db.keys.push(key);
    const payment = booking.payment;
    if (booking.hold_expires_at && new Date(booking.hold_expires_at) <= new Date()) {
      booking.status = "expired";
      booking.cancellable = false;
      payment.status = "canceled";
      return problem(409, "hold-expired", "Your seats were held for a limited time and that time is up. Please book again.");
    }
    const body = (await request.json()) as { card?: { number: string }; otp?: string };
    const succeed = (last4: string) => {
      Object.assign(payment, { status: "succeeded", card_brand: "visa", card_last4: last4, failure_message: null, next_action: null });
      Object.assign(booking, { status: "confirmed", hold_expires_at: null });
      notify(GUEST.id, { kind: "booking_confirmed", title: `Booking ${booking.reference} confirmed`, booking_id: booking.id });
      return HttpResponse.json(booking);
    };
    if (body.otp !== undefined) {
      if (body.otp === "123456") return succeed("3184");
      return problem(402, "otp-incorrect", "That one-time password is not right.", { attempts_left: 2 });
    }
    const number = body.card?.number.replace(/\s/g, "") ?? "";
    if (number === "4242424242424242") return succeed("4242");
    if (number === "4000002760003184") {
      Object.assign(payment, {
        status: "requires_action",
        card_brand: "visa",
        card_last4: "3184",
        next_action: { type: "otp", message: "Enter the one-time password your bank sent you. In the sandbox it is 123456." },
      });
      return HttpResponse.json(booking);
    }
    payment.failure_message = "Your card was declined.";
    return problem(402, "payment-declined", "Your card was declined.", { decline_code: "card_declined" });
  }),

  http.post("/api/payments/:id/sync", ({ params }) => {
    const booking = db.bookings.find((b) => b.payment?.id === Number(params.id));
    if (!booking?.payment) return problem(404, "not-found", "No such payment");
    if (db.paidOnStripe.includes(booking.payment.id)) {
      Object.assign(booking.payment, { status: "succeeded", card_brand: "visa", card_last4: "4242" });
      Object.assign(booking, { status: "confirmed", hold_expires_at: null });
    }
    return HttpResponse.json(booking);
  }),

  http.post("/api/bookings/:id/cancel", ({ params }) => {
    const booking = db.bookings.find((b) => b.id === Number(params.id));
    if (!booking) return problem(404, "not-found", "No such booking");
    if (booking.status === "cancelled") return problem(409, "already-cancelled", "Already cancelled.");
    if (booking.payment?.status === "succeeded") {
      Object.assign(booking.payment, { status: "refunded", refunded_amount: booking.payment.amount });
    } else if (booking.payment) {
      booking.payment.status = "canceled";
    }
    booking.status = "cancelled";
    booking.cancellable = false;
    booking.cancelled_at = new Date().toISOString();
    const event = db.events.find((e) => e.id === booking.event.id);
    if (event) event.seats_available += booking.tickets;
    return HttpResponse.json(booking);
  }),

  http.post("/api/events", async ({ request }) => {
    if (!caller(request)?.is_admin) return problem(403, "forbidden", "Admins only.");
    const draft = (await request.json()) as EventDraft;
    if (db.events.some((e) => e.code === draft.code.toUpperCase())) {
      return problem(409, "event-code-taken", `Event code "${draft.code.toUpperCase()}" is already in use.`);
    }
    const event = anEvent({ ...draft, code: draft.code.toUpperCase(), capacity: draft.seats_available });
    db.events.push(event);
    return HttpResponse.json(event, { status: 201 });
  }),

  http.put("/api/events/:id", async ({ request, params }) => {
    const event = db.events.find((e) => e.id === Number(params.id));
    if (!event) return problem(404, "not-found", "No such event");
    const draft = (await request.json()) as EventDraft;
    Object.assign(event, { ...draft, code: draft.code.toUpperCase(), seats_available: event.seats_available });
    return HttpResponse.json(event);
  }),

  http.delete("/api/events/:id", ({ params }) => {
    db.events = db.events.filter((e) => e.id !== Number(params.id));
    return new HttpResponse(null, { status: 204 });
  }),

  http.post("/api/events/:id/add-seats", async ({ request, params }) => {
    const event = db.events.find((e) => e.id === Number(params.id));
    if (!event) return problem(404, "not-found", "No such event");
    const { seats } = (await request.json()) as { seats: number };
    event.seats_available += seats;
    event.capacity += seats;
    return HttpResponse.json(event);
  }),
];

export const server = setupServer(...handlers);
