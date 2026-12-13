import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ADMIN, db, resetDb } from "@/test/fakeApi";
import { aBooking, anEvent } from "@/test/fixtures";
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

describe("the booking overview (admins)", () => {
  const mira = { id: 1, full_name: "Mira Kapoor", email: "mira@example.com" };
  const ravi = { id: 3, full_name: "Ravi Shah", email: "ravi@example.com" };

  it("lists every booking with who made it and narrows the list down", async () => {
    resetDb();
    db.bookings = [
      { ...aBooking({ reference: "KEEP-2345", tickets: 2, total_price: 2500 }), guest: mira },
      { ...aBooking({ reference: "DROP-6789", status: "cancelled", cancellable: false }), guest: ravi },
    ];
    const { user } = renderApp("/box-office", ADMIN);

    await user.click(await screen.findByRole("tab", { name: "Bookings" }));
    const kept = await screen.findByRole("row", { name: /KEEP-2345/ });
    expect(kept).toHaveTextContent("Mira Kapoor");
    expect(kept).toHaveTextContent("mira@example.com");
    expect(kept).toHaveTextContent("₹2,500");
    expect(kept).toHaveTextContent("Confirmed");
    expect(screen.getByText("2 bookings")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Status"), "cancelled");
    await waitFor(() => expect(screen.queryByRole("row", { name: /KEEP-2345/ })).not.toBeInTheDocument());
    expect(screen.getByRole("row", { name: /DROP-6789/ })).toHaveTextContent("Ravi Shah");

    await user.selectOptions(screen.getByLabelText("Status"), "");
    await user.type(screen.getByLabelText("Find a booking"), "mira{Enter}");
    await waitFor(() => expect(screen.queryByRole("row", { name: /DROP-6789/ })).not.toBeInTheDocument());
    expect(screen.getByRole("row", { name: /KEEP-2345/ })).toBeInTheDocument();
    expect(db.requests.at(-1)).toContain("q=mira");
  });

  it("opens the bookings for one event from its row", async () => {
    const jazz = anEvent({ name: "Monsoon Jazz Sessions" });
    resetDb([jazz]);
    db.bookings = [{ ...aBooking({ reference: "JAZZ-2345", event: { ...aBooking().event, id: jazz.id, name: jazz.name } }), guest: mira }];
    const { user } = renderApp("/box-office", ADMIN);

    await user.click(await screen.findByRole("button", { name: "Bookings for Monsoon Jazz Sessions" }));

    expect(screen.getByRole("tab", { name: "Bookings" })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByRole("row", { name: /JAZZ-2345/ })).toBeInTheDocument();
    expect(screen.getByLabelText("Event")).toHaveValue(String(jazz.id));
    expect(db.requests.at(-1)).toContain(`event_id=${jazz.id}`);
  });

  it("pages through a long list", async () => {
    resetDb();
    db.bookings = Array.from({ length: 30 }, (_, i) => ({
      ...aBooking({ reference: `PAGE-${String(1000 + i)}` }),
      guest: mira,
    }));
    const { user } = renderApp("/box-office", ADMIN);

    await user.click(await screen.findByRole("tab", { name: "Bookings" }));
    expect(await screen.findByText("Showing 1–25 of 30")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Next page" }));

    expect(await screen.findByText("Showing 26–30 of 30")).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /PAGE-1029/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
  });

  it("says so when nothing matches", async () => {
    resetDb();
    const { user } = renderApp("/box-office", ADMIN);

    await user.click(await screen.findByRole("tab", { name: "Bookings" }));

    expect(await screen.findByText("No bookings match.")).toBeInTheDocument();
  });
});
