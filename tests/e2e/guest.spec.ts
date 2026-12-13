import { expect, test } from "@playwright/test";

import { eventNamed, freshEmail, payWithTestCard, registerGuest } from "./support";

test("a guest joins, books two seats, finds the ticket and cancels it @phone", async ({ page, request }) => {
  await page.goto("/join");
  await page.getByLabel("Your name").fill("Asha Iyer");
  await page.getByLabel("Email").fill(freshEmail());
  await page.getByLabel("Password", { exact: true }).fill("opening-night");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "What's on" })).toBeVisible();

  const book = page.getByRole("button", { name: /^Book / }).first();
  const name = (await book.getAttribute("aria-label"))!.replace(/^Book /, "");
  const before = (await eventNamed(request, name)).seats_available;

  await book.click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "More tickets" }).click();
  await sheet.getByRole("button", { name: /^Book 2 tickets for ₹/ }).click();
  // The seats are held as soon as the guest reaches the pay step.
  await expect(sheet.getByRole("timer")).toBeVisible();
  expect((await eventNamed(request, name)).seats_available).toBe(before - 2);
  await payWithTestCard(page);

  const reference = (await sheet.getByText(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/).textContent())!;
  expect((await eventNamed(request, name)).seats_available).toBe(before - 2);

  await page.goto("/tickets");
  const pass = page.getByRole("article", { name: new RegExp(reference) });
  await expect(pass).toContainText("2 tickets");
  await expect(pass).toContainText(name);
  await expect(pass).toContainText("Paid with Visa •••• 4242");

  await pass.getByRole("button", { name: "Cancel booking" }).click();
  await pass.getByRole("button", { name: "Yes, cancel 2 tickets" }).click();
  await expect(pass.getByText("Cancelled", { exact: true })).toBeVisible();
  await expect(pass).toContainText(/Refunded ₹[\d,]+ to Visa •••• 4242/);
  expect((await eventNamed(request, name)).seats_available).toBe(before);

  await page.getByRole("tab", { name: "Cancelled 1" }).click();
  await expect(page.getByRole("article", { name: new RegExp(reference) })).toBeVisible();
});

test("a guest cannot reach the box office, in the app or through the API", async ({ page, request }) => {
  const guest = await registerGuest(request);

  expect((await request.get("/api/bookings", { headers: guest })).status()).toBe(403);
  expect((await request.post("/api/events", { headers: guest, data: {} })).status()).toBe(403);
  expect((await request.get("/api/bookings")).status()).toBe(401);

  await page.goto("/join");
  await page.getByLabel("Your name").fill("Nosy Guest");
  await page.getByLabel("Email").fill(freshEmail("nosy"));
  await page.getByLabel("Password", { exact: true }).fill("opening-night");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "What's on" })).toBeVisible();

  await page.goto("/box-office");
  await expect(page.getByRole("heading", { level: 1, name: "What's on" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Box office" })).toHaveCount(0);
});

test("no page is wider than a phone screen @phone", async ({ page }) => {
  const fitsTheScreen = async (path: string) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const { scroll, screen } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      screen: document.documentElement.clientWidth,
    }));
    expect(scroll, `${path} is ${scroll}px wide on a ${screen}px screen`).toBeLessThanOrEqual(screen);
  };

  await fitsTheScreen("/sign-in");
  await fitsTheScreen("/join");
  await page.getByLabel("Your name").fill("Small Screen");
  await page.getByLabel("Email").fill(freshEmail("phone"));
  await page.getByLabel("Password", { exact: true }).fill("opening-night");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "What's on" })).toBeVisible();
  await fitsTheScreen("/");
  await fitsTheScreen("/tickets");
});
