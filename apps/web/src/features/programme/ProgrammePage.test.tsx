import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { db, GUEST, resetDb } from "@/test/fakeApi";
import { anEvent } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";

const soon = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

function station(name: string) {
  return screen.getByRole("article", { name });
}

describe("the programme", () => {
  it("lists upcoming events with venue, price and seats left", async () => {
    resetDb([anEvent({ name: "Ragas After Midnight", venue: "Tata Theatre, Mumbai", price: 1250, seats_available: 86 })]);
    renderApp("/", GUEST);

    const row = await screen.findByRole("article", { name: "Ragas After Midnight" });
    expect(row).toHaveTextContent("Tata Theatre, Mumbai");
    expect(row).toHaveTextContent("₹1,250");
    expect(row).toHaveTextContent("86 seats left");
  });

  it("disables Book for sold-out events and says why", async () => {
    resetDb([anEvent({ name: "Zonal Final", seats_available: 0 })]);
    renderApp("/", GUEST);

    await screen.findByText("Zonal Final");
    const book = within(station("Zonal Final")).getByRole("button", { name: /sold out/i });
    expect(book).toBeDisabled();
  });

  it("disables Book for events that have started", async () => {
    const started = anEvent({ name: "Already On", starts_at: new Date(Date.now() + 1500).toISOString() });
    resetDb([started]);
    renderApp("/", GUEST);
    await screen.findByText("Already On");

    await waitFor(
      () => expect(within(station("Already On")).getByRole("button", { name: /started/i })).toBeDisabled(),
      { timeout: 4000 },
    );
  });

  it("says so plainly when nothing is on", async () => {
    renderApp("/", GUEST);

    expect(await screen.findByText(/nothing is scheduled yet/i)).toBeInTheDocument();
  });

  it("filters by category through the search API and keeps it in the address bar", async () => {
    resetDb([
      anEvent({ name: "Ragas After Midnight", category: "concert", starts_at: soon(3) }),
      anEvent({ name: "The Lantern Keeper", category: "theatre", starts_at: soon(4) }),
    ]);
    const { user } = renderApp("/", GUEST);
    await screen.findByText("The Lantern Keeper");

    await user.click(screen.getByRole("button", { name: "Theatre" }));

    await waitFor(() => expect(screen.queryByText("Ragas After Midnight")).not.toBeInTheDocument());
    expect(screen.getByText("The Lantern Keeper")).toBeInTheDocument();
    expect(window.location.search).toBe("?category=theatre");
    expect(db.requests.at(-1)).toBe("?category=theatre");
  });

  it("searches by text and price, and clears back to everything", async () => {
    resetDb([
      anEvent({ name: "Ragas After Midnight", price: 1250 }),
      anEvent({ name: "Full Moon over the Rann", venue: "Dhordo, Kutch", price: 0 }),
    ]);
    const { user } = renderApp("/", GUEST);
    await screen.findByText("Ragas After Midnight");

    await user.type(screen.getByLabelText("Search events"), "kutch");
    await user.click(screen.getByRole("button", { name: "Search" }));

    await waitFor(() => expect(screen.queryByText("Ragas After Midnight")).not.toBeInTheDocument());
    expect(screen.getByText("Full Moon over the Rann")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(await screen.findByText("Ragas After Midnight")).toBeInTheDocument();
  });

  it("reads filters from a shared link", async () => {
    resetDb([
      anEvent({ name: "Cheap seats", price: 300 }),
      anEvent({ name: "Front row", price: 5000 }),
    ]);
    renderApp("/?max=1000", GUEST);

    expect(await screen.findByText("Cheap seats")).toBeInTheDocument();
    expect(screen.queryByText("Front row")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Highest price")).toHaveValue("1000");
  });

  it("explains when no event matches the filters", async () => {
    resetDb([anEvent({ name: "Ragas After Midnight", category: "concert" })]);
    renderApp("/?category=sports", GUEST);

    expect(await screen.findByText(/no events match/i)).toBeInTheDocument();
  });
});

describe("booking from the programme", () => {
  it("books tickets with the − / + stepper and shows the live total", async () => {
    resetDb([anEvent({ name: "Monsoon Jazz Sessions", price: 1800, seats_available: 5, code: "MONSOON" })]);
    const { user } = renderApp("/", GUEST);

    await user.click(await screen.findByRole("button", { name: "Book Monsoon Jazz Sessions" }));
    const sheet = await screen.findByRole("dialog", { name: /monsoon jazz sessions/i });

    expect(within(sheet).getByRole("button", { name: "Fewer tickets" })).toBeDisabled();
    await user.click(within(sheet).getByRole("button", { name: "More tickets" }));
    await user.click(within(sheet).getByRole("button", { name: "More tickets" }));

    expect(within(sheet).getByLabelText("Tickets")).toHaveValue("3");
    expect(within(sheet).getByTestId("total")).toHaveTextContent("₹5,400");

    await user.click(within(sheet).getByRole("button", { name: "Book 3 tickets for ₹5,400" }));

    // The seats are held while the guest pays.
    expect(await within(sheet).findByRole("heading", { name: "Pay ₹5,400" })).toBeInTheDocument();
    await user.type(within(sheet).getByLabelText("Card number"), "4242 4242 4242 4242");
    await user.type(within(sheet).getByLabelText("Expiry (MM/YY)"), "12/30");
    await user.type(within(sheet).getByLabelText("Security code"), "123");
    await user.click(within(sheet).getByRole("button", { name: "Pay ₹5,400" }));

    expect(await within(sheet).findByText("K7QF-2MXD")).toBeInTheDocument();
    expect(within(sheet).getByText(/3 tickets booked/i)).toBeInTheDocument();
    expect(db.events[0]?.seats_available).toBe(2);
  });

  it("stops at the seats left", async () => {
    resetDb([anEvent({ name: "Lantern", seats_available: 2 })]);
    const { user } = renderApp("/", GUEST);

    await user.click(await screen.findByRole("button", { name: "Book Lantern" }));
    const sheet = await screen.findByRole("dialog");
    const more = within(sheet).getByRole("button", { name: "More tickets" });
    await user.click(more);

    expect(within(sheet).getByLabelText("Tickets")).toHaveValue("2");
    expect(more).toBeDisabled();
  });

  it("shows the server's reason when a booking is refused", async () => {
    resetDb([anEvent({ name: "Lantern", code: "LANTERN", seats_available: 4 })]);
    const { user } = renderApp("/", GUEST);
    await user.click(await screen.findByRole("button", { name: "Book Lantern" }));
    const sheet = await screen.findByRole("dialog");
    await user.click(within(sheet).getByRole("button", { name: "More tickets" }));
    db.events[0]!.seats_available = 1; // someone else books in the meantime

    await user.click(within(sheet).getByRole("button", { name: /^Book \d+ tickets? for/ }));

    expect(await within(sheet).findByRole("alert")).toHaveTextContent("Only 1 seats are left for LANTERN.");
  });
});
