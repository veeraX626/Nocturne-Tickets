import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ADMIN, db, GUEST, notify, resetDb } from "@/test/fakeApi";
import { aNotification, anEvent } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";

const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

describe("the notification bell", () => {
  it("shows how many notifications are unread", async () => {
    db.notifications[GUEST.id] = [aNotification(), aNotification(), aNotification({ read_at: minutesAgo(1) })];
    renderApp("/tickets", GUEST);
    expect(await screen.findByRole("button", { name: "Notifications, 2 unread" })).toBeInTheDocument();
  });

  it("says nothing extra when everything is read", async () => {
    db.notifications[GUEST.id] = [aNotification({ read_at: minutesAgo(1) })];
    renderApp("/tickets", GUEST);
    expect(await screen.findByRole("button", { name: "Notifications" })).toBeInTheDocument();
  });

  it("opens a panel listing notifications, newest first, with how long ago", async () => {
    db.notifications[GUEST.id] = [
      aNotification({ title: "Refund of ₹2,500 sent", kind: "refund_issued", created_at: minutesAgo(3) }),
      aNotification({ title: "Booking K7QF-2MXD cancelled", kind: "booking_cancelled", created_at: minutesAgo(90), read_at: minutesAgo(80) }),
    ];
    const { user } = renderApp("/", GUEST);
    await user.click(await screen.findByRole("button", { name: /^Notifications/ }));

    const panel = await screen.findByRole("dialog", { name: "Notifications" });
    const items = await within(panel).findAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Refund of ₹2,500 sent");
    expect(items[0]).toHaveTextContent("3 min ago");
    expect(items[0]).toHaveTextContent(/unread/i);
    expect(items[1]).toHaveTextContent("1 h ago");
    expect(items[1]).not.toHaveTextContent(/unread/i);
  });

  it("opening a notification marks it read and goes where it points", async () => {
    db.notifications[GUEST.id] = [aNotification({ title: "Booking K7QF-2MXD confirmed" })];
    const { user } = renderApp("/", GUEST);
    await user.click(await screen.findByRole("button", { name: "Notifications, 1 unread" }));
    const panel = await screen.findByRole("dialog", { name: "Notifications" });
    await user.click(await within(panel).findByRole("button", { name: /Booking K7QF-2MXD confirmed/ }));

    await waitFor(() => expect(window.location.pathname).toBe("/tickets"));
    expect(db.notifications[GUEST.id]![0]!.read_at).not.toBeNull();
    expect(await screen.findByRole("button", { name: "Notifications" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Notifications" })).not.toBeInTheDocument();
  });

  it("marks everything read at once", async () => {
    db.notifications[GUEST.id] = [aNotification(), aNotification()];
    const { user } = renderApp("/", GUEST);
    await user.click(await screen.findByRole("button", { name: "Notifications, 2 unread" }));
    const panel = await screen.findByRole("dialog", { name: "Notifications" });
    await user.click(within(panel).getByRole("button", { name: "Mark all as read" }));
    expect(await screen.findByRole("button", { name: "Notifications" })).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Mark all as read" })).toBeDisabled();
  });

  it("has a calm empty state", async () => {
    const { user } = renderApp("/", GUEST);
    await user.click(await screen.findByRole("button", { name: "Notifications" }));
    expect(await screen.findByText(/you're all caught up/i)).toBeInTheDocument();
  });

  it("closes on Escape and gives focus back to the bell", async () => {
    const { user } = renderApp("/", GUEST);
    const bell = await screen.findByRole("button", { name: "Notifications" });
    await user.click(bell);
    await screen.findByRole("dialog", { name: "Notifications" });
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Notifications" })).not.toBeInTheDocument();
    expect(bell).toHaveFocus();
    expect(bell).toHaveAttribute("aria-expanded", "false");
  });

  it("loads earlier notifications on request", async () => {
    db.notifications[GUEST.id] = Array.from({ length: 25 }, (_, i) =>
      aNotification({ id: 100 - i, title: `Notice ${i + 1}`, read_at: minutesAgo(1) }),
    );
    const { user } = renderApp("/", GUEST);
    await user.click(await screen.findByRole("button", { name: "Notifications" }));
    const panel = await screen.findByRole("dialog", { name: "Notifications" });
    expect(await within(panel).findAllByRole("listitem")).toHaveLength(20);
    await user.click(within(panel).getByRole("button", { name: "Show earlier" }));
    await waitFor(() => expect(within(panel).getAllByRole("listitem")).toHaveLength(25));
    expect(within(panel).queryByRole("button", { name: "Show earlier" })).not.toBeInTheDocument();
  });

  it("picks up the news right after a booking", async () => {
    resetDb([anEvent({ name: "Full Moon over the Rann", price: 0 })]);
    const { user } = renderApp("/", GUEST);
    expect(await screen.findByRole("button", { name: "Notifications" })).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Book Full Moon over the Rann" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: /^Book 1 ticket for free/ }));
    expect(await screen.findByRole("button", { name: "Notifications, 1 unread" })).toBeInTheDocument();
  });

  it("is there for the box office too", async () => {
    notify(ADMIN.id, { kind: "welcome", title: "Welcome to Nocturne" });
    renderApp("/box-office", ADMIN);
    expect(await screen.findByRole("button", { name: "Notifications, 1 unread" })).toBeInTheDocument();
  });
});
