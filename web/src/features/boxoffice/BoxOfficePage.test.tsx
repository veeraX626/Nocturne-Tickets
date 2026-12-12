import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ADMIN, db, resetDb } from "@/test/fakeApi";
import { anEvent } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";

describe("the box office (admins)", () => {
  it("lists every event with its code and seats", async () => {
    resetDb([anEvent({ name: "Ragas After Midnight", code: "RAGA-MID", seats_available: 86, capacity: 320 })]);
    renderApp("/box-office", ADMIN);

    const row = await screen.findByRole("row", { name: /Ragas After Midnight/ });
    expect(row).toHaveTextContent("RAGA-MID");
    expect(row).toHaveTextContent("86 of 320");
  });

  it("schedules a new event", async () => {
    const { user } = renderApp("/box-office", ADMIN);

    await user.click(await screen.findByRole("button", { name: "New event" }));
    const form = screen.getByRole("form", { name: "New event" });
    await user.type(within(form).getByLabelText("Code"), "kiln-01");
    await user.type(within(form).getByLabelText("Name"), "Clay & Kiln");
    await user.type(within(form).getByLabelText("Venue"), "Kala Ghoda Studio, Mumbai");
    await user.selectOptions(within(form).getByLabelText("Category"), "workshop");
    await user.type(within(form).getByLabelText("Date and time"), "2031-03-14T11:00");
    await user.clear(within(form).getByLabelText("Price (₹)"));
    await user.type(within(form).getByLabelText("Price (₹)"), "2200");
    await user.click(within(form).getByRole("button", { name: "More seats" }));
    await user.click(within(form).getByRole("button", { name: "Schedule event" }));

    expect(await screen.findByRole("row", { name: /Clay & Kiln/ })).toHaveTextContent("KILN-01");
    expect(db.events[0]).toMatchObject({ category: "workshop", price: 2200 });
    expect(db.events[0]?.seats_available).toBeGreaterThan(0);
    expect(new Date(db.events[0]!.starts_at).getFullYear()).toBe(2031);
  });

  it("shows a duplicate code as an error on the code field", async () => {
    resetDb([anEvent({ code: "TAKEN" })]);
    const { user } = renderApp("/box-office", ADMIN);

    await user.click(await screen.findByRole("button", { name: "New event" }));
    const form = screen.getByRole("form", { name: "New event" });
    await user.type(within(form).getByLabelText("Code"), "taken");
    await user.type(within(form).getByLabelText("Name"), "Second");
    await user.type(within(form).getByLabelText("Venue"), "Somewhere");
    await user.type(within(form).getByLabelText("Date and time"), "2031-03-14T11:00");
    await user.click(within(form).getByRole("button", { name: "Schedule event" }));

    expect(await within(form).findByRole("alert")).toHaveTextContent('Event code "TAKEN" is already in use.');
  });

  it("edits an event's details", async () => {
    resetDb([anEvent({ name: "Old name" })]);
    const { user } = renderApp("/box-office", ADMIN);

    const row = await screen.findByRole("row", { name: /Old name/ });
    await user.click(within(row).getByRole("button", { name: "Edit Old name" }));
    const form = screen.getByRole("form", { name: "Edit Old name" });
    await user.clear(within(form).getByLabelText("Name"));
    await user.type(within(form).getByLabelText("Name"), "New name");
    await user.click(within(form).getByRole("button", { name: "Save changes" }));

    expect(await screen.findByRole("row", { name: /New name/ })).toBeInTheDocument();
    expect(db.events[0]?.name).toBe("New name");
  });

  it("adds seats with the − / + stepper", async () => {
    resetDb([anEvent({ name: "Lantern", seats_available: 0, capacity: 280 })]);
    const { user } = renderApp("/box-office", ADMIN);

    const row = await screen.findByRole("row", { name: /Lantern/ });
    await user.click(within(row).getByRole("button", { name: "Add seats to Lantern" }));
    const dialog = await screen.findByRole("dialog", { name: /add seats/i });
    const field = within(dialog).getByLabelText("Seats to add");
    await user.clear(field);
    await user.type(field, "48");
    await user.click(within(dialog).getByRole("button", { name: "More seats" }));
    await user.click(within(dialog).getByRole("button", { name: "Add 49 seats" }));

    await waitFor(() => expect(db.events[0]?.seats_available).toBe(49));
    expect(await screen.findByRole("row", { name: /Lantern/ })).toHaveTextContent("49 of 329");
  });

  it("deletes an event after confirming", async () => {
    resetDb([anEvent({ name: "Doomed" })]);
    const { user } = renderApp("/box-office", ADMIN);

    const row = await screen.findByRole("row", { name: /Doomed/ });
    await user.click(within(row).getByRole("button", { name: "Delete Doomed" }));
    const confirm = await screen.findByRole("alertdialog", { name: /delete doomed/i });
    await user.click(within(confirm).getByRole("button", { name: "Delete event" }));

    await waitFor(() => expect(screen.queryByRole("row", { name: /Doomed/ })).not.toBeInTheDocument());
    expect(db.events).toEqual([]);
  });
});
