import { expect, test } from "@playwright/test";

import { admin, eventNamed, freshEmail, registerGuest, tokenFor } from "./support";

test("a guest pays through a bank challenge, then cancels and is refunded", async ({ page, request }) => {
  await page.goto("/join");
  await page.getByLabel("Your name").fill("Rohan Desai");
  await page.getByLabel("Email").fill(freshEmail("payer"));
  await page.getByLabel("Password", { exact: true }).fill("opening-night");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "What's on" })).toBeVisible();

  const book = page.getByRole("button", { name: /^Book / }).first();
  const name = (await book.getAttribute("aria-label"))!.replace(/^Book /, "");
  const before = (await eventNamed(request, name)).seats_available;
  await book.click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: /^Book 1 ticket for ₹/ }).click();

  // A declined card first: the API's reason is shown and nothing is charged.
  await sheet.getByLabel("Card number").fill("4000 0000 0000 0002");
  await sheet.getByLabel("Expiry (MM/YY)").fill("12/34");
  await sheet.getByLabel("Security code").fill("123");
  await sheet.getByRole("button", { name: /^Pay ₹/ }).click();
  await expect(sheet.getByRole("alert")).toContainText(/declined/i);

  // Then a card whose bank asks for a one-time password.
  await sheet.getByLabel("Card number").fill("4000 0027 6000 3184");
  await sheet.getByRole("button", { name: /^Pay ₹/ }).click();
  await sheet.getByLabel("One-time password").fill("111111");
  await sheet.getByRole("button", { name: "Confirm payment" }).click();
  await expect(sheet.getByRole("alert")).toContainText(/not right/i);
  await sheet.getByLabel("One-time password").fill("123456");
  await sheet.getByRole("button", { name: "Confirm payment" }).click();

  await expect(sheet.getByText("1 ticket booked")).toBeVisible();
  await expect(sheet.getByText(/Paid with Visa •••• 3184/)).toBeVisible();
  const reference = (await sheet.getByText(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/).textContent())!;
  expect((await eventNamed(request, name)).seats_available).toBe(before - 1);

  await page.goto("/tickets");
  const pass = page.getByRole("article", { name: new RegExp(reference) });
  await expect(pass.getByText("Confirmed", { exact: true })).toBeVisible();
  await pass.getByRole("button", { name: "Cancel booking" }).click();
  await pass.getByRole("button", { name: "Yes, cancel 1 ticket" }).click();
  await expect(pass).toContainText(/Refunded ₹[\d,]+ to Visa •••• 3184/);
  expect((await eventNamed(request, name)).seats_available).toBe(before);

  // The box office ledger tells the whole story, in order.
  const boxOffice = await tokenFor(request, admin.email, admin.password);
  const bookings = (await (await request.get(`/api/bookings?q=${reference}`, { headers: boxOffice })).json()) as {
    items: { payment: { id: number } }[];
  };
  const ledger = (await (await request.get(`/api/payments/${bookings.items[0]!.payment.id}/ledger`, { headers: boxOffice })).json()) as {
    kind: string;
  }[];
  expect(ledger.map((entry) => entry.kind)).toEqual(["decline", "challenge", "charge", "refund"]);
});

test("a held booking can be paid later from My tickets", async ({ page }) => {
  await page.goto("/join");
  await page.getByLabel("Your name").fill("Later Payer");
  await page.getByLabel("Email").fill(freshEmail("later"));
  await page.getByLabel("Password", { exact: true }).fill("opening-night");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByRole("button", { name: /^Book / }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: /^Book 1 ticket for ₹/ }).click();
  await expect(page.getByRole("dialog").getByRole("timer")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();

  await page.goto("/tickets");
  const pass = page.getByRole("article").first();
  await expect(pass).toContainText("Awaiting payment");
  await pass.getByRole("button", { name: "Complete payment" }).click();
  const dialog = page.getByRole("dialog", { name: "Complete payment" });
  await dialog.getByRole("button", { name: "Use the test card" }).click();
  await dialog.getByRole("button", { name: /^Pay ₹/ }).click();
  await expect(pass.getByText("Confirmed", { exact: true })).toBeVisible();
});

test("a retried request with the same Idempotency-Key books once over real HTTP", async ({ request }) => {
  const guest = await registerGuest(request, "Retry Guest");
  const programme = (await (await request.get("/api/events", { headers: guest })).json()) as { name: string; seats_available: number }[];
  const event = await eventNamed(request, programme.find((e) => e.seats_available >= 10)!.name);
  const headers = { ...guest, "Idempotency-Key": `retry-${Date.now()}` };
  const first = await request.post(`/api/events/${event.id}/book`, { headers, data: { tickets: 2 } });
  const again = await request.post(`/api/events/${event.id}/book`, { headers, data: { tickets: 2 } });
  expect(first.status()).toBe(201);
  expect(again.status()).toBe(201);
  expect(again.headers()["idempotent-replayed"]).toBe("true");
  expect(((await again.json()) as { id: number }).id).toBe(((await first.json()) as { id: number }).id);
  expect((await eventNamed(request, event.name)).seats_available).toBe(event.seats_available - 2);
});
