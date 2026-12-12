import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { db, GUEST, resetDb } from "@/test/fakeApi";
import { anEvent } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";

describe("signing in and out", () => {
  it("sends a signed-out visitor to the sign-in page", async () => {
    renderApp("/");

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

    expect(await screen.findByRole("heading", { name: /sign in/i })).toBeInTheDocument();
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
