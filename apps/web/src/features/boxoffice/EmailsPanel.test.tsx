import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ADMIN, db } from "@/test/fakeApi";
import { anEmail } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";

async function openEmails() {
  const view = renderApp("/box-office", ADMIN);
  await view.user.click(await screen.findByRole("tab", { name: /Emails/ }));
  return view;
}

describe("the box office's email outbox", () => {
  it("lists what was sent and what is waiting, with any delivery error", async () => {
    db.emails = [
      anEmail({ to_name: "Arjun Rao", subject: "Welcome to Nocturne, Arjun", status: "failed", attempts: 6, last_error: "421 Service not available", sent_at: null }),
      anEmail({ to_name: "Mira Kapoor", status: "sent" }),
    ];
    await openEmails();
    const failed = await screen.findByRole("row", { name: /Arjun Rao/ });
    expect(failed).toHaveTextContent("Failed");
    expect(failed).toHaveTextContent("421 Service not available");
    expect(failed).toHaveTextContent("6");
    expect(screen.getByRole("row", { name: /Mira Kapoor/ })).toHaveTextContent("Sent");
  });

  it("filters by status", async () => {
    db.emails = [anEmail({ to_name: "Arjun Rao", status: "failed", sent_at: null }), anEmail({ to_name: "Mira Kapoor" })];
    const { user } = await openEmails();
    await screen.findByRole("row", { name: /Mira Kapoor/ });
    await user.selectOptions(screen.getByLabelText("Status"), "failed");
    await waitFor(() => expect(screen.queryByRole("row", { name: /Mira Kapoor/ })).not.toBeInTheDocument());
    expect(screen.getByRole("row", { name: /Arjun Rao/ })).toBeInTheDocument();
    expect(db.requests.at(-1)).toContain("status=failed");
  });

  it("sends a failed email again", async () => {
    db.emails = [anEmail({ to_name: "Arjun Rao", status: "failed", last_error: "boom", sent_at: null })];
    const { user } = await openEmails();
    const row = await screen.findByRole("row", { name: /Arjun Rao/ });
    await user.click(within(row).getByRole("button", { name: "Send again" }));
    await waitFor(() => expect(row).toHaveTextContent("Queued"));
    expect(db.emails[0]!.status).toBe("queued");
    expect(within(row).queryByRole("button", { name: "Send again" })).not.toBeInTheDocument();
  });

  it("shows an email as the guest received it", async () => {
    db.emails = [anEmail({ subject: "Your tickets for Lantern · K7QF-2MXD", text_body: "Hello Mira Kapoor,\n\nYour tickets are confirmed." })];
    const { user } = await openEmails();
    const row = await screen.findByRole("row", { name: /Your tickets for Lantern/ });
    await user.click(within(row).getByRole("button", { name: "View" }));
    const dialog = await screen.findByRole("dialog", { name: "Your tickets for Lantern · K7QF-2MXD" });
    expect(within(dialog).getByTitle("Email preview")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("tab", { name: "Plain text" }));
    expect(within(dialog).getByText(/Your tickets are confirmed\./)).toBeInTheDocument();
  });

  it("has an empty state", async () => {
    await openEmails();
    expect(await screen.findByText(/no emails yet/i)).toBeInTheDocument();
  });
});
