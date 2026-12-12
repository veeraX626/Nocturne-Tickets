import { expect, test } from "@playwright/test";

import { admin, eventNamed, payFor, registerGuest, signInThroughTheForm } from "./support";

test("the box office schedules an event, opens seats, sees who booked and deletes it", async ({ page, request }) => {
  const name = `Lantern Walk ${Date.now()}`;
  const code = `LNT-${String(Date.now()).slice(-6)}`;
  await signInThroughTheForm(page, admin.email, admin.password);
  await page.goto("/box-office");

  await page.getByRole("button", { name: "New event" }).click();
  const form = page.getByRole("form", { name: "New event" });
  await form.getByLabel("Code").fill(code);
  await form.getByLabel("Name").fill(name);
  await form.getByLabel("Venue").fill("Sanjay Gandhi National Park, Mumbai");
  await form.getByLabel("Category").selectOption("festival");
  await form.getByLabel("Date and time").fill("2031-03-14T19:30");
  await form.getByLabel("Price (₹)").fill("450");
  await form.getByRole("button", { name: "More seats" }).click();
  await form.getByRole("button", { name: "Schedule event" }).click();

  const row = page.getByRole("row", { name: new RegExp(name) });
  await expect(row).toContainText(code);
  await expect(row).toContainText("110 of 110");

  await row.getByRole("button", { name: `Add seats to ${name}` }).click();
  await page.getByRole("button", { name: "Add 10 seats" }).click();
  await expect(row).toContainText("120 of 120");

  // A guest books through the API while the box office watches.
  const event = await eventNamed(request, name);
  const guest = await registerGuest(request, "Kabir Menon");
  const booked = await request.post(`/api/events/${event.id}/book`, { headers: guest, data: { tickets: 3 } });
  expect(booked.status()).toBe(201);
  const held = (await booked.json()) as { reference: string; status: string; payment: { id: number } | null };
  expect(held.status).toBe("pending");
  await payFor(request, guest, held);
  const { reference } = held;

  await row.getByRole("button", { name: `Bookings for ${name}` }).click();
  const bookingRow = page.getByRole("row", { name: new RegExp(reference) });
  await expect(bookingRow).toContainText("Kabir Menon");
  await expect(bookingRow).toContainText("₹1,350");
  await expect(bookingRow).toContainText("Confirmed");

  await page.getByRole("tab", { name: "Events" }).click();
  await row.getByRole("button", { name: `Delete ${name}` }).click();
  await page.getByRole("button", { name: "Delete event" }).click();
  await expect(page.getByRole("row", { name: new RegExp(name) })).toHaveCount(0);

  // The guest keeps a record: the booking is cancelled, not gone.
  const mine = (await (await request.get("/api/bookings/me", { headers: guest })).json()) as { reference: string; status: string }[];
  expect(mine.find((b) => b.reference === reference)?.status).toBe("cancelled");
});

test("the box office fits a phone screen, tables scrolling inside their frame @phone", async ({ page }) => {
  await signInThroughTheForm(page, admin.email, admin.password);
  for (const view of ["Events", "Bookings"]) {
    await page.goto("/box-office");
    await page.getByRole("tab", { name: view }).click();
    await expect(page.getByRole("table")).toBeVisible();
    const { scroll, screen } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      screen: document.documentElement.clientWidth,
    }));
    expect(scroll, `${view}: ${scroll}px wide on a ${screen}px screen`).toBeLessThanOrEqual(screen);
  }
});
