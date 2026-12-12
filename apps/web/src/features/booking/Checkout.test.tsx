import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { db, GUEST, resetDb } from "@/test/fakeApi";
import { anEvent } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";

async function openCheckout(price = 1250, tickets = 1) {
  resetDb([anEvent({ name: "Ragas After Midnight", price, seats_available: 10 })]);
  const view = renderApp("/", GUEST);
  await view.user.click(await screen.findByRole("button", { name: "Book Ragas After Midnight" }));
  const sheet = await screen.findByRole("dialog", { name: /ragas after midnight/i });
  for (let i = 1; i < tickets; i++) await view.user.click(within(sheet).getByRole("button", { name: "More tickets" }));
  return { ...view, sheet };
}

async function fillCard(user: Awaited<ReturnType<typeof openCheckout>>["user"], sheet: HTMLElement, number: string) {
  await user.type(within(sheet).getByLabelText("Card number"), number);
  await user.type(within(sheet).getByLabelText("Expiry (MM/YY)"), "12/30");
  await user.type(within(sheet).getByLabelText("Security code"), "123");
}

describe("checkout", () => {
  it("holds the seats with a visible countdown while the guest pays", async () => {
    const { user, sheet } = await openCheckout(1250, 2);
    await user.click(within(sheet).getByRole("button", { name: "Book 2 tickets for ₹2,500" }));

    expect(await within(sheet).findByRole("heading", { name: "Pay ₹2,500" })).toBeInTheDocument();
    expect(within(sheet).getByText(/seats held for (10:00|9:5\d)/i)).toBeInTheDocument();
    expect(db.events[0]?.seats_available).toBe(8);
  });

  it("pays with a test card and issues the ticket, sending an idempotency key", async () => {
    const { user, sheet } = await openCheckout();
    await user.click(within(sheet).getByRole("button", { name: "Book 1 ticket for ₹1,250" }));
    await within(sheet).findByRole("heading", { name: "Pay ₹1,250" });

    await fillCard(user, sheet, "4242424242424242");
    expect(within(sheet).getByLabelText("Card number")).toHaveValue("4242 4242 4242 4242");
    await user.click(within(sheet).getByRole("button", { name: "Pay ₹1,250" }));

    expect(await within(sheet).findByText(/1 ticket booked/i)).toBeInTheDocument();
    expect(within(sheet).getByText(/paid with visa •••• 4242/i)).toBeInTheDocument();
    expect(db.keys).toHaveLength(2);
    expect(new Set(db.keys).size).toBe(2);
  });

  it("fills the sandbox test card in one tap", async () => {
    const { user, sheet } = await openCheckout();
    await user.click(within(sheet).getByRole("button", { name: "Book 1 ticket for ₹1,250" }));
    await user.click(await within(sheet).findByRole("button", { name: "Use the test card" }));
    expect(within(sheet).getByLabelText("Card number")).toHaveValue("4242 4242 4242 4242");
    expect(within(sheet).getByLabelText("Expiry (MM/YY)")).not.toHaveValue("");
  });

  it("explains a declined card and lets the guest try another", async () => {
    const { user, sheet } = await openCheckout();
    await user.click(within(sheet).getByRole("button", { name: "Book 1 ticket for ₹1,250" }));
    await within(sheet).findByRole("heading", { name: "Pay ₹1,250" });

    await fillCard(user, sheet, "4000000000000002");
    await user.click(within(sheet).getByRole("button", { name: "Pay ₹1,250" }));
    expect(await within(sheet).findByRole("alert")).toHaveTextContent("Your card was declined.");

    await user.clear(within(sheet).getByLabelText("Card number"));
    await user.type(within(sheet).getByLabelText("Card number"), "4242424242424242");
    await user.click(within(sheet).getByRole("button", { name: "Pay ₹1,250" }));
    expect(await within(sheet).findByText(/1 ticket booked/i)).toBeInTheDocument();
  });

  it("asks for the bank's one-time password when the card is challenged", async () => {
    const { user, sheet } = await openCheckout();
    await user.click(within(sheet).getByRole("button", { name: "Book 1 ticket for ₹1,250" }));
    await within(sheet).findByRole("heading", { name: "Pay ₹1,250" });
    await fillCard(user, sheet, "4000002760003184");
    await user.click(within(sheet).getByRole("button", { name: "Pay ₹1,250" }));

    const otp = await within(sheet).findByLabelText("One-time password");
    expect(within(sheet).getByText(/in the sandbox it is 123456/i)).toBeInTheDocument();
    await user.type(otp, "000000");
    await user.click(within(sheet).getByRole("button", { name: "Confirm payment" }));
    expect(await within(sheet).findByRole("alert")).toHaveTextContent(/not right/i);

    await user.clear(otp);
    await user.type(otp, "123456");
    await user.click(within(sheet).getByRole("button", { name: "Confirm payment" }));
    expect(await within(sheet).findByText(/1 ticket booked/i)).toBeInTheDocument();
  });

  it("says so when the hold has run out", async () => {
    const { user, sheet } = await openCheckout();
    await user.click(within(sheet).getByRole("button", { name: "Book 1 ticket for ₹1,250" }));
    await within(sheet).findByRole("heading", { name: "Pay ₹1,250" });
    db.bookings[0]!.hold_expires_at = new Date(Date.now() - 1000).toISOString();

    await fillCard(user, sheet, "4242424242424242");
    await user.click(within(sheet).getByRole("button", { name: "Pay ₹1,250" }));
    expect(await within(sheet).findByText(/your hold ran out/i)).toBeInTheDocument();
    expect(within(sheet).queryByLabelText("Card number")).not.toBeInTheDocument();
  });

  it("confirms a free event straight away", async () => {
    const { user, sheet } = await openCheckout(0, 2);
    await user.click(within(sheet).getByRole("button", { name: "Book 2 tickets for free" }));
    expect(await within(sheet).findByText(/2 tickets booked/i)).toBeInTheDocument();
    expect(within(sheet).queryByLabelText("Card number")).not.toBeInTheDocument();
  });

  it("sends the guest to Stripe when the API uses Stripe Checkout", async () => {
    const { user, sheet } = await openCheckout();
    db.gateway = "stripe";
    await user.click(within(sheet).getByRole("button", { name: "Book 1 ticket for ₹1,250" }));
    const link = await within(sheet).findByRole("link", { name: "Pay ₹1,250 with Stripe" });
    expect(link).toHaveAttribute("href", "https://checkout.stripe.test/pay/cs_test_1");
    expect(within(sheet).queryByLabelText("Card number")).not.toBeInTheDocument();
  });
});

describe("payments on My tickets", () => {
  it("lets a guest finish paying for a held booking", async () => {
    const { user, sheet } = await openCheckout();
    await user.click(within(sheet).getByRole("button", { name: "Book 1 ticket for ₹1,250" }));
    await within(sheet).findByRole("heading", { name: "Pay ₹1,250" });
    await user.click(within(sheet).getByRole("button", { name: "Close" }));

    await user.click(screen.getAllByRole("link", { name: /my tickets/i })[0]!);
    const pass = await screen.findByRole("article", { name: /K7QF-2MXD/ });
    expect(pass).toHaveTextContent("Awaiting payment");
    await user.click(within(pass).getByRole("button", { name: "Complete payment" }));

    const dialog = await screen.findByRole("dialog", { name: "Complete payment" });
    await fillCard(user, dialog, "4242424242424242");
    await user.click(within(dialog).getByRole("button", { name: "Pay ₹1,250" }));
    await waitFor(() => expect(within(pass).getByText("Confirmed")).toBeInTheDocument());
  });

  it("shows refunds, failed holds and how a booking was paid", async () => {
    const { user, sheet } = await openCheckout();
    await user.click(within(sheet).getByRole("button", { name: "Book 1 ticket for ₹1,250" }));
    await within(sheet).findByRole("heading", { name: "Pay ₹1,250" });
    await fillCard(user, sheet, "4242424242424242");
    await user.click(within(sheet).getByRole("button", { name: "Pay ₹1,250" }));
    await within(sheet).findByText(/1 ticket booked/i);
    await user.click(within(sheet).getByRole("link", { name: "See my tickets" }));

    const pass = await screen.findByRole("article", { name: /K7QF-2MXD/ });
    expect(pass).toHaveTextContent(/paid with visa •••• 4242/i);
    await user.click(within(pass).getByRole("button", { name: "Cancel booking" }));
    await user.click(within(pass).getByRole("button", { name: /yes, cancel/i }));
    await waitFor(() => expect(pass).toHaveTextContent(/refunded ₹1,250 to visa •••• 4242/i));
  });

  it("checks a Stripe payment when the guest comes back from Stripe", async () => {
    resetDb([anEvent({ name: "Ragas After Midnight", price: 1250 })]);
    db.gateway = "stripe";
    const { user } = renderApp("/", GUEST);
    await user.click(await screen.findByRole("button", { name: "Book Ragas After Midnight" }));
    const sheet = await screen.findByRole("dialog");
    await user.click(within(sheet).getByRole("button", { name: "Book 1 ticket for ₹1,250" }));
    await within(sheet).findByRole("link", { name: /with stripe/i });
    const paymentId = db.bookings[0]!.payment!.id;
    db.paidOnStripe.push(paymentId);

    window.history.replaceState(null, "", `/tickets?payment=${paymentId}&session_id=cs_test_1`);
    renderApp(`/tickets?payment=${paymentId}&session_id=cs_test_1`, GUEST);
    expect(await screen.findByText(/payment received/i)).toBeInTheDocument();
    await waitFor(() => expect(window.location.search).toBe(""));
  });

  it("files expired holds with the cancelled bookings", async () => {
    resetDb([anEvent()]);
    const event = db.events[0]!;
    db.bookings = [
      {
        id: 900, reference: "LATE-2345", tickets: 1, unit_price: 100, total_price: 100, status: "expired",
        booked_at: new Date().toISOString(), hold_expires_at: null, cancelled_at: null, cancellable: false,
        event: { id: event.id, code: event.code, name: event.name, venue: event.venue, category: event.category, starts_at: event.starts_at, withdrawn: false },
        payment: null,
      },
    ];
    const { user } = renderApp("/tickets", GUEST);
    const pass = await screen.findByRole("article", { name: /LATE-2345/ });
    expect(pass).toHaveTextContent("Expired");
    expect(pass).toHaveTextContent(/nothing was charged/i);
    await user.click(screen.getByRole("tab", { name: /cancelled/i }));
    expect(screen.getByRole("article", { name: /LATE-2345/ })).toBeInTheDocument();
  });
});
