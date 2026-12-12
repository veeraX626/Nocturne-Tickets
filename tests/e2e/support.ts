import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const admin = {
  email: process.env.E2E_ADMIN_EMAIL ?? "host@nocturne.app",
  password: process.env.E2E_ADMIN_PASSWORD ?? "",
};

let serial = 0;
/** A unique email for a guest created by this test run. */
export const freshEmail = (who = "guest") => `${who}-${Date.now()}-${++serial}@example.com`;

/** A bearer header for an account, signed in straight against the API. */
export async function tokenFor(request: APIRequestContext, email: string, password: string) {
  const response = await request.post("/api/auth/login", { data: { email, password } });
  expect(response.status(), await response.text()).toBe(200);
  const { access_token } = (await response.json()) as { access_token: string };
  return { Authorization: `Bearer ${access_token}` };
}

/** Register a guest through the API and return their bearer header. */
export async function registerGuest(request: APIRequestContext, name = "API Guest") {
  const response = await request.post("/api/auth/register", {
    data: { full_name: name, email: freshEmail("api"), password: "opening-night" },
  });
  expect(response.status(), await response.text()).toBe(201);
  const { access_token } = (await response.json()) as { access_token: string };
  return { Authorization: `Bearer ${access_token}` };
}

interface EventRow {
  id: number;
  name: string;
  seats_available: number;
}

/** What the database says about an event right now, read as the admin. */
export async function eventNamed(request: APIRequestContext, name: string): Promise<EventRow> {
  const headers = await tokenFor(request, admin.email, admin.password);
  const response = await request.get("/api/events?include_past=true", { headers });
  const event = ((await response.json()) as EventRow[]).find((e) => e.name === name);
  if (!event) throw new Error(`No event named ${name}`);
  return event;
}

/** The sandbox card that always approves. */
export const APPROVED_CARD = { number: "4242424242424242", exp_month: 12, exp_year: 2034, cvc: "123", holder: "E2E Guest" };

/** Pay for a held booking through the API, as the checkout form would. */
export async function payFor(request: APIRequestContext, headers: Record<string, string>, booking: { payment: { id: number } | null }) {
  if (!booking.payment) return;
  const paid = await request.post(`/api/payments/${booking.payment.id}/confirm`, { headers, data: { card: APPROVED_CARD } });
  expect(paid.status(), await paid.text()).toBe(200);
}

/** In the open booking sheet: fill the sandbox test card and pay. */
export async function payWithTestCard(page: Page) {
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("timer")).toContainText(/seats held for/i);
  await sheet.getByRole("button", { name: "Use the test card" }).click();
  await sheet.getByRole("button", { name: /^Pay ₹/ }).click();
}

export async function signInThroughTheForm(page: Page, email: string, password: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "What's on" })).toBeVisible();
}
