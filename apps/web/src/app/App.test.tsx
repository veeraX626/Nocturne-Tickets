import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { http, HttpResponse } from "msw";

import { db, GUEST, resetDb, server } from "@/test/fakeApi";
import { anEvent } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";

describe("signing in and out", () => {
  it("lets a signed-out visitor browse the programme, and asks them to sign in only to book", async () => {
    resetDb([anEvent({ name: "Monsoon Jazz Sessions" })]);
    const { user } = renderApp("/");

    expect(await screen.findByText("Monsoon Jazz Sessions")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /sign in/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /my tickets/i })).not.toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: /book/i })[0]!);
    await user.click(await screen.findByRole("button", { name: /sign in to book 1 ticket/i }));
    expect(await screen.findByRole("heading", { name: /sign in/i })).toBeInTheDocument();
  });

  it("brings the visitor back to the event they chose after signing in", async () => {
    resetDb([anEvent({ name: "Monsoon Jazz Sessions" })]);
    const { user } = renderApp("/");
    await user.click((await screen.findAllByRole("button", { name: /book/i }))[0]!);
    await user.click(await screen.findByRole("button", { name: /sign in to book/i }));

    await user.type(await screen.findByLabelText("Email"), "mira@example.com");
    await user.type(screen.getByLabelText("Password"), "opening-night");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("button", { name: /book 1 ticket for/i })).toBeInTheDocument();
  });

  it("keeps My tickets behind sign-in", async () => {
    renderApp("/tickets");
    expect(await screen.findByRole("heading", { name: /sign in/i })).toBeInTheDocument();
  });

  it("signs in and lands on the programme", async () => {
    resetDb([anEvent({ name: "Monsoon Jazz Sessions" })]);
    const { user } = renderApp("/sign-in");

    await user.type(screen.getByLabelText("Email"), "mira@example.com");
    await user.type(screen.getByLabelText("Password"), "opening-night");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("Monsoon Jazz Sessions")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "What's on" })).toBeInTheDocument();
  });

  it("shows the server's reason when sign-in fails", async () => {
    const { user } = renderApp("/sign-in");

    await user.type(screen.getByLabelText("Email"), "mira@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Email or password is incorrect.");
  });

  it("shows and hides the password on request", async () => {
    const { user } = renderApp("/sign-in");
    const field = screen.getByLabelText("Password");
    await user.type(field, "opening-night");
    expect(field).toHaveAttribute("type", "password");

    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(field).toHaveAttribute("type", "text");
    expect(field).toHaveValue("opening-night");

    await user.click(screen.getByRole("button", { name: "Hide password" }));
    expect(field).toHaveAttribute("type", "password");
  });

  it("explains a sign-in lock-out from too many attempts", async () => {
    server.use(
      http.post("/api/auth/login", () =>
        HttpResponse.json(
          { type: "urn:nocturne:problem:too-many-attempts", title: "", status: 429, detail: "Too many sign-in attempts for this account. Try again in 14 minutes.", retry_after: 840 },
          { status: 429, headers: { "content-type": "application/problem+json", "retry-after": "840" } },
        ),
      ),
    );
    const { user } = renderApp("/sign-in");

    await user.type(screen.getByLabelText("Email"), "mira@example.com");
    await user.type(screen.getByLabelText("Password"), "opening-night");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Too many sign-in attempts for this account. Try again in 14 minutes.");
  });

  it("creates an account and shows field errors from the API next to the field", async () => {
    const { user } = renderApp("/join");

    await user.type(screen.getByLabelText("Your name"), "Arjun Rao");
    await user.type(screen.getByLabelText("Email"), "arjun@example.com");
    await user.type(screen.getByLabelText("Password"), "short");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByText("String should have at least 8 characters")).toBeInTheDocument();

    await user.clear(screen.getByLabelText("Password"));
    await user.type(screen.getByLabelText("Password"), "long-enough-now");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("heading", { level: 1, name: "What's on" })).toBeInTheDocument();
  });

  it("signs out from the navigation", async () => {
    const { user } = renderApp("/", GUEST);

    await user.click(await screen.findByRole("button", { name: "Sign out" }));

    // Back to browsing as a guest.
    expect(await screen.findByRole("link", { name: /sign in/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign out" })).not.toBeInTheDocument();
  });

  it("returns to sign-in when the API says the session expired", async () => {
    db.accounts = db.accounts.filter((a) => a.id !== GUEST.id); // token no longer valid
    renderApp("/tickets", GUEST);

    expect(await screen.findByRole("heading", { name: /sign in/i })).toBeInTheDocument();
  });

  it("hides the box office from guests", async () => {
    renderApp("/box-office", GUEST);

    const nav = await screen.findByRole("navigation", { name: "Main" });
    expect(within(nav).queryByRole("link", { name: /box office/i })).not.toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 1, name: "What's on" })).toBeInTheDocument();
  });
});
