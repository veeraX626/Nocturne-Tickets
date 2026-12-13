import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { FixedClock } from "../../src/domain/clock.js";
import { createEvent, registerGuest, signInAdmin, type Session } from "../support/factories.js";
import { resetDatabase, startHarness } from "../support/harness.js";

const clock = new FixedClock("2027-01-01T10:00:00Z");
const harness = startHarness({ clock }, { JWT_EXPIRES_IN: "365d" });
const app = harness.app;
afterAll(() => harness.close());

let guest: Session;

beforeAll(async () => {
  await resetDatabase(harness.pool);
  const admin = await signInAdmin(app, harness.pool);
  guest = await registerGuest(app);
  await createEvent(app, admin, { code: "RAGA-MID", name: "Ragas After Midnight", venue: "Tata Theatre, Mumbai", category: "concert", starts_at: "2027-01-10T17:00:00Z", price: 1250 });
  await createEvent(app, admin, { code: "SHIP-SML", name: "Build Small, Ship Often", venue: "Jio World Centre, Mumbai", category: "conference", starts_at: "2027-01-20T04:00:00Z", price: 4999 });
  await createEvent(app, admin, { code: "LANTERN", name: "The Lantern Keeper", venue: "Ranga Shankara, Bengaluru", category: "theatre", starts_at: "2027-01-15T14:00:00Z", price: 450 });
  await createEvent(app, admin, { code: "RANN-FM", name: "Full Moon over the Rann", venue: "Dhordo, Kutch", category: "festival", starts_at: "2027-02-01T12:30:00Z", price: 0 });
  await createEvent(app, admin, { code: "PCT-100", name: "100% Unplugged", venue: "Blue Frog, Mumbai", category: "concert", starts_at: "2027-01-12T15:00:00Z", price: 700 });
  await createEvent(app, admin, { code: "UNDER-SC", name: "Under_score Live", venue: "Hard Rock, Pune", category: "concert", starts_at: "2027-01-13T15:00:00Z", price: 800 });
  const early = await createEvent(app, admin, { code: "EARLY", name: "Early Ragas", venue: "Somewhere, Mumbai", category: "concert", starts_at: "2027-01-01T12:00:00Z", price: 100 });
  const gone = await createEvent(app, admin, { code: "GONE", name: "Withdrawn Ragas", venue: "Tata Theatre, Mumbai", category: "concert", starts_at: "2027-01-25T12:00:00Z", price: 100 });
  await request(app).delete(`/api/events/${gone.id}`).set(admin.auth);
  clock.set("2027-01-02T10:00:00Z"); // EARLY has now started
  void early;
});

async function codes(query: string): Promise<string[]> {
  const response = await request(app).get(`/api/events/search?${query}`).set(guest.auth);
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return response.body.map((e: { code: string }) => e.code);
}

describe("GET /api/events/search", () => {
  it("with no filters lists every upcoming live event, soonest first", async () => {
    expect(await codes("")).toEqual(["RAGA-MID", "PCT-100", "UNDER-SC", "LANTERN", "SHIP-SML", "RANN-FM"]);
  });

  it("matches part of a name, ignoring case", async () => {
    expect(await codes("name=ragas")).toEqual(["RAGA-MID"]);
  });

  it("matches part of a venue", async () => {
    expect(await codes("venue=mumbai")).toEqual(["RAGA-MID", "PCT-100", "SHIP-SML"]);
  });

  it("q looks in the name, the venue and the code", async () => {
    expect(await codes("q=lantern")).toEqual(["LANTERN"]);
    expect(await codes("q=kutch")).toEqual(["RANN-FM"]);
    expect(await codes("q=ship-sml")).toEqual(["SHIP-SML"]);
  });

  it("takes one or more categories", async () => {
    expect(await codes("category=theatre")).toEqual(["LANTERN"]);
    expect(await codes("category=theatre&category=festival")).toEqual(["LANTERN", "RANN-FM"]);
  });

  it("filters by a date range of whole UTC days, both ends included", async () => {
    expect(await codes("date_from=2027-01-12&date_to=2027-01-15")).toEqual(["PCT-100", "UNDER-SC", "LANTERN"]);
  });

  it("filters by exact instants with offsets, as the web app sends them", async () => {
    const from = encodeURIComponent("2027-01-15T00:00:00+05:30");
    const to = encodeURIComponent("2027-01-20T23:59:59.999+05:30");
    expect(await codes(`date_from=${from}&date_to=${to}`)).toEqual(["LANTERN", "SHIP-SML"]);
  });

  it("filters by a price range, both ends included", async () => {
    expect(await codes("price_min=450&price_max=800")).toEqual(["PCT-100", "UNDER-SC", "LANTERN"]);
    expect(await codes("price_max=0")).toEqual(["RANN-FM"]);
  });

  it("combines every filter", async () => {
    expect(await codes("category=concert&venue=mumbai&price_max=1000")).toEqual(["PCT-100"]);
  });

  it("treats % and _ as plain characters, not wildcards", async () => {
    expect(await codes(`q=${encodeURIComponent("100%")}`)).toEqual(["PCT-100"]);
    expect(await codes("name=ga_")).toEqual([]); // as a wildcard, _ would match "Ragas"
    expect(await codes("name=under_")).toEqual(["UNDER-SC"]);
  });

  it("never returns started or withdrawn events", async () => {
    expect(await codes("q=ragas")).toEqual(["RAGA-MID"]);
  });

  it.each([
    ["price_min=900&price_max=100", "price_min"],
    ["date_from=2027-02-01&date_to=2027-01-01", "date_from"],
    ["date_from=2027-01-01T10:00:00", "date_from"],
    ["category=opera", "category"],
    ["price_min=cheap", "price_min"],
    ["colour=red", "colour"],
  ])("rejects %s with 422", async (query, field) => {
    const response = await request(app).get(`/api/events/search?${query}`).set(guest.auth);
    expect(response.status).toBe(422);
    expect(JSON.stringify(response.body.errors)).toContain(field);
  });

  it("is public: guests search without signing in", async () => {
    expect((await request(app).get("/api/events/search?q=x")).status).toBe(200);
  });
});
