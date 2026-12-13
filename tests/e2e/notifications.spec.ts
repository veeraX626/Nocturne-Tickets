import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { admin, freshEmail, payWithTestCard, signInThroughTheForm, tokenFor } from "./support";

/** The .eml files the API wrote for one recipient (EMAIL_TRANSPORT=file). */
async function emailsTo(address: string): Promise<string[]> {
  const dir = process.env.E2E_OUTBOX_DIR!;
  const names = await readdir(dir).catch(() => [] as string[]);
  const files = await Promise.all(names.map((name) => readFile(join(dir, name), "utf8")));
  return files.filter((raw) => raw.includes(`<${address}>`));
}

test("a booking produces a notification in the bell and an email that is actually sent @phone", async ({ page, request }) => {
  const email = freshEmail("notify");
  await page.goto("/join");
  await page.getByLabel("Your name").fill("Kavya Menon");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("opening-night");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "What's on" })).toBeVisible();

  // Joining earns a welcome.
  const bell = page.getByRole("button", { name: /^Notifications/ });
  await expect(bell).toHaveAccessibleName("Notifications, 1 unread");

  const book = page.getByRole("button", { name: /^Book / }).first();
  const eventName = (await book.getAttribute("aria-label"))!.replace(/^Book /, "");
  await book.click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: /^Book 1 ticket/ }).click();
  await payWithTestCard(page);
  const reference = (await sheet.getByText(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/).textContent())!;
  await page.keyboard.press("Escape");

  // The confirmation shows up without a reload.
  await expect(bell).toHaveAccessibleName("Notifications, 2 unread");
  await bell.click();
  const panel = page.getByRole("dialog", { name: "Notifications" });
  const confirmed = panel.getByRole("button", { name: new RegExp(`Booking ${reference} confirmed`) });
  await expect(confirmed).toContainText(eventName);
  await confirmed.click();
  await expect(page).toHaveURL(/\/tickets$/);
  await expect(bell).toHaveAccessibleName("Notifications, 1 unread");

  // The dispatcher sends the confirmation: the outbox says so, and the email exists.
  const headers = await tokenFor(request, admin.email, admin.password);
  await expect
    .poll(async () => {
      const response = await request.get("/api/emails?limit=100", { headers });
      const { items } = (await response.json()) as { items: { to_address: string; kind: string; status: string }[] };
      return items.filter((item) => item.to_address === email).map((item) => `${item.kind}:${item.status}`).sort();
    })
    .toEqual(["booking_confirmed:sent", "welcome:sent"]);

  const sent = await emailsTo(email);
  const ticket = sent.find((raw) => raw.includes(reference));
  expect(ticket).toBeDefined();
  expect(ticket).toContain("Auto-Submitted: auto-generated");
  expect(ticket).toContain("Content-Type: text/html");
});

test("the box office reads the outbox and previews what a guest received", async ({ page, request }) => {
  const email = freshEmail("outbox");
  const joined = await request.post("/api/auth/register", { data: { full_name: "Rohan Das", email, password: "opening-night" } });
  expect(joined.status()).toBe(201);

  await signInThroughTheForm(page, admin.email, admin.password);
  await page.getByRole("link", { name: "Box office" }).click();
  await page.getByRole("tab", { name: "Emails" }).click();
  const row = page.getByRole("row", { name: new RegExp(email) });
  await expect(row).toContainText("Welcome to Nocturne, Rohan", { timeout: 20_000 });
  await expect(row).toContainText("Sent", { timeout: 20_000 });

  await row.getByRole("button", { name: "View" }).click();
  const preview = page.getByRole("dialog", { name: "Welcome to Nocturne, Rohan" });
  await expect(preview.frameLocator("iframe[title='Email preview']").getByText(/Rohan/).first()).toBeVisible();
  await preview.getByRole("tab", { name: "Plain text" }).click();
  await expect(preview.getByText(/Rohan/).first()).toBeVisible();
});
