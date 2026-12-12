import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { db, GUEST } from "@/test/fakeApi";
import { aBooking, anEvent } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";

describe("my tickets", () => {
  it("lists bookings with reference, tickets and total", async () => {
    db.bookings = [aBooking({ reference: "ABCD-2345", tickets: 3, total_price: 3750 })];
    renderApp("/tickets", GUEST);

    const pass = await screen.findByRole("article", { name: /ABCD-2345/ });
    expect(pass).toHaveTextContent("3 tickets");
    expect(pass).toHaveTextContent("₹3,750");
  });

  it("cancels only after an inline confirmation", async () => {
    const event = anEvent({ seats_available: 10 });
    db.events = [event];
    db.bookings = [aBooking({ reference: "WXYZ-7777", tickets: 2, event: { ...aBooking().event, id: event.id } })];
    const { user } = renderApp("/tickets", GUEST);
    const pass = await screen.findByRole("article", { name: /WXYZ-7777/ });

    await user.click(within(pass).getByRole("button", { name: "Cancel booking" }));
    await user.click(within(pass).getByRole("button", { name: "Keep it" }));
    expect(db.bookings[0]?.status).toBe("confirmed");

    await user.click(within(pass).getByRole("button", { name: "Cancel booking" }));
    await user.click(within(pass).getByRole("button", { name: "Yes, cancel 2 tickets" }));

    await waitFor(() => expect(within(pass).getByText("Cancelled")).toBeInTheDocument());
    expect(db.events[0]?.seats_available).toBe(12);
    expect(within(pass).queryByRole("button", { name: "Cancel booking" })).not.toBeInTheDocument();
  });

  it("offers no cancel button when a booking can no longer be cancelled", async () => {
    db.bookings = [aBooking({ reference: "PAST-2222", cancellable: false })];
    renderApp("/tickets", GUEST);

    const pass = await screen.findByRole("article", { name: /PAST-2222/ });
    expect(within(pass).queryByRole("button", { name: "Cancel booking" })).not.toBeInTheDocument();
  });

  it("marks bookings for withdrawn events", async () => {
    db.bookings = [
      aBooking({ reference: "GONE-3333", status: "cancelled", cancellable: false, event: { ...aBooking().event, withdrawn: true } }),
    ];
    renderApp("/tickets", GUEST);

    const pass = await screen.findByRole("article", { name: /GONE-3333/ });
    expect(pass).toHaveTextContent(/withdrawn by the organiser/i);
  });

  it("points to the programme when there are no bookings", async () => {
    renderApp("/tickets", GUEST);

    expect(await screen.findByRole("link", { name: "Browse what's on" })).toBeInTheDocument();
  });
});
