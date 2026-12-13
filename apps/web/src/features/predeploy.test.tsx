import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { PaymentStep } from "@/features/booking/PaymentStep";
import { DoorPanel } from "@/features/boxoffice/DoorPanel";
import { SeatPasses } from "@/features/tickets/SeatPasses";
import { useSession } from "@/features/session/store";
import { apiBase } from "@/lib/http";
import type { Booking, CheckoutProof } from "@/lib/types";
import { ADMIN, GUEST, server } from "@/test/fakeApi";
import { aBooking, aPayment } from "@/test/fixtures";

function withQueries(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

function signIn(account = GUEST) {
  useSession.getState().signIn({ access_token: `token-${account.id}`, token_type: "bearer", expires_in: 3600, user: account });
}

const problem = (status: number, slug: string, detail: string, extra: object = {}) =>
  HttpResponse.json({ type: `urn:nocturne:problem:${slug}`, status, detail, ...extra }, { status, headers: { "Content-Type": "application/problem+json" } });

describe("where the API lives", () => {
  it("defaults to /api and accepts a hosted API URL", () => {
    expect(apiBase(undefined)).toBe("/api");
    expect(apiBase("")).toBe("/api");
    expect(apiBase("https://nocturne-api.onrender.com/api/")).toBe("https://nocturne-api.onrender.com/api");
  });
});

describe("paying with Razorpay", () => {
  const held = () =>
    aBooking({
      status: "pending",
      hold_expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
      payment: aPayment({ gateway: "razorpay", gateway_ref: null, amount: 1000 }),
    });

  /** Razorpay Checkout, faked: it pays (or is closed) as soon as it opens. */
  function fakeCheckout(outcome: "pay" | "close") {
    const opened: Record<string, unknown>[] = [];
    window.Razorpay = class {
      constructor(private readonly options: Record<string, unknown>) {
        opened.push(options);
      }
      on() {}
      open() {
        const { handler, modal } = this.options as { handler(p: CheckoutProof): void; modal: { ondismiss(): void } };
        if (outcome === "pay") handler({ razorpay_order_id: "order_TEST123", razorpay_payment_id: "pay_TEST123", razorpay_signature: "a".repeat(64) });
        else modal.ondismiss();
      }
    };
    return opened;
  }

  it("opens an order priced by the server, verifies the result and hands back the confirmed booking", async () => {
    signIn();
    const booking = held();
    const verified: unknown[] = [];
    server.use(
      http.post("/api/payments/orders", () =>
        HttpResponse.json({ key_id: "rzp_test_key", order_id: "order_TEST123", amount: 1000, amount_paise: 100000, currency: "INR", name: "Nocturne", description: "2 × Show", prefill: { name: "Mira", email: "mira@example.com" }, booking }, { status: 201 }),
      ),
      http.post("/api/payments/verify", async ({ request }) => {
        verified.push(await request.json());
        return HttpResponse.json({ ...booking, status: "confirmed", payment: { ...booking.payment, status: "succeeded" } });
      }),
    );
    const opened = fakeCheckout("pay");
    const onPaid = vi.fn();
    withQueries(<PaymentStep booking={booking} onPaid={onPaid} />);

    expect(screen.getByRole("timer")).toHaveTextContent(/seats held for/i);
    await userEvent.setup().click(screen.getByRole("button", { name: /pay ₹1,000 with razorpay/i }));

    await waitFor(() => expect(onPaid).toHaveBeenCalledWith(expect.objectContaining({ status: "confirmed" })));
    expect(opened[0]).toMatchObject({ key: "rzp_test_key", order_id: "order_TEST123", amount: 100000 });
    expect(verified).toEqual([{ razorpay_order_id: "order_TEST123", razorpay_payment_id: "pay_TEST123", razorpay_signature: "a".repeat(64) }]);
  });

  it("keeps the hold and offers a retry when Checkout is closed", async () => {
    signIn();
    const booking = held();
    server.use(
      http.post("/api/payments/orders", () =>
        HttpResponse.json({ key_id: "k", order_id: "order_TEST123", amount: 1000, amount_paise: 100000, currency: "INR", name: "Nocturne", description: "", prefill: { name: "", email: "" }, booking }, { status: 201 }),
      ),
    );
    fakeCheckout("close");
    withQueries(<PaymentStep booking={booking} onPaid={vi.fn()} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /with razorpay/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/seats are still held/i);
    expect(screen.getByRole("button", { name: /try again: pay ₹1,000/i })).toBeInTheDocument();
  });

  it("shows the expired state when the hold ran out", async () => {
    signIn();
    server.use(http.post("/api/payments/orders", () => problem(409, "hold-expired", "Your seats were held for a limited time and that time is up.")));
    withQueries(<PaymentStep booking={held()} onPaid={vi.fn()} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /with razorpay/i }));
    expect(await screen.findByRole("heading", { name: /your hold ran out/i })).toBeInTheDocument();
  });

  it("explains when payments are not configured", async () => {
    signIn();
    server.use(http.post("/api/payments/orders", () => problem(503, "payments-not-configured", "Online payments are not set up on this server yet.")));
    withQueries(<PaymentStep booking={held()} onPaid={vi.fn()} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /with razorpay/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/not set up/i);
  });
});

describe("QR passes", () => {
  const booking: Booking = aBooking({
    tickets: 3,
    issued_tickets: [
      { id: 1, seat_number: 1, seats: 3, ticket_code: "NCT-AAAA-BBBB-CCCC", qr_token: "NCT-AAAA-BBBB-CCCC.sig1", status: "valid", checked_in_at: null },
      { id: 2, seat_number: 2, seats: 3, ticket_code: "NCT-DDDD-EEEE-FFFF", qr_token: "NCT-DDDD-EEEE-FFFF.sig2", status: "checked_in", checked_in_at: new Date().toISOString() },
      { id: 3, seat_number: 3, seats: 3, ticket_code: "NCT-GGGG-HHHH-JJJJ", qr_token: "NCT-GGGG-HHHH-JJJJ.sig3", status: "cancelled", checked_in_at: null },
    ],
  });

  it("shows one card per seat with a scannable QR and its status", async () => {
    render(<SeatPasses booking={booking} />);
    const cards = screen.getAllByRole("article");
    expect(cards).toHaveLength(3);
    expect(cards[0]).toHaveAccessibleName("Seat 1 of 3, Valid");
    expect(cards[1]).toHaveAccessibleName("Seat 2 of 3, Checked in");
    expect(cards[2]).toHaveAccessibleName("Seat 3 of 3, Cancelled");
    const name = /qr code for .*seat 1 of 3, ticket NCT-AAAA-BBBB-CCCC/i;
    await waitFor(() => expect(within(cards[0]!).getByRole("img", { name })).toHaveAttribute("src", expect.stringMatching(/^data:image\/svg\+xml/)));
  });

  it("prints just the chosen pass, and only valid passes can be printed", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    render(<SeatPasses booking={booking} />);
    const buttons = screen.getAllByRole("button", { name: /print pass/i });
    expect(buttons).toHaveLength(1);
    await userEvent.setup().click(buttons[0]!);
    expect(print).toHaveBeenCalledOnce();
    expect(screen.getAllByRole("article")[0]).toHaveClass("printing-pass");
    window.dispatchEvent(new Event("afterprint"));
    expect(screen.getAllByRole("article")[0]).not.toHaveClass("printing-pass");
  });
});

describe("door check-in", () => {
  const admission = {
    ticket: { ticket_code: "NCT-AAAA-BBBB-CCCC", status: "checked_in", seat_number: 1, seats: 2, reference: "K7QF-2MXD", guest_name: "Mira Kapoor", event: { id: 1, code: "JAZZ", name: "Monsoon Jazz" }, checked_in_at: new Date().toISOString() },
    count: { checked_in: 1, admissible: 2 },
  };

  it("admits a valid pass in green, with the count, then refuses the second scan in red", async () => {
    signIn(ADMIN);
    let scans = 0;
    server.use(
      http.get("/api/admin/tickets/stats", () => HttpResponse.json({ checked_in: 4, admissible: 10 })),
      http.post("/api/admin/tickets/check-in", () =>
        ++scans === 1
          ? HttpResponse.json(admission)
          : problem(409, "already-checked-in", "Already checked in.", { checked_in_at: "2027-01-01T14:00:00Z", guest_name: "Mira Kapoor", event_name: "Monsoon Jazz" }),
      ),
    );
    const user = userEvent.setup();
    withQueries(<DoorPanel />);
    expect(await screen.findByRole("progressbar", { name: "4 of 10 tickets checked in" })).toBeInTheDocument();

    const field = screen.getByLabelText(/scan a pass/i);
    expect(field).toHaveFocus();
    await user.type(field, "NCT-AAAA-BBBB-CCCC.sig{Enter}");
    const ok = await screen.findByRole("status");
    expect(ok).toHaveTextContent(/admit/i);
    expect(ok).toHaveTextContent(/mira kapoor, seat 1 of 2 for monsoon jazz/i);
    expect(screen.getByRole("progressbar", { name: "1 of 2 tickets checked in" })).toBeInTheDocument();
    expect(field).toHaveValue("");

    await user.type(field, "NCT-AAAA-BBBB-CCCC.sig{Enter}");
    const no = await screen.findByRole("alert");
    expect(no).toHaveTextContent(/already checked in/i);
    expect(no).toHaveTextContent(/do not admit again/i);
  });

  it("calls out a forged QR", async () => {
    signIn(ADMIN);
    server.use(
      http.get("/api/admin/tickets/stats", () => HttpResponse.json({ checked_in: 0, admissible: 0 })),
      http.post("/api/admin/tickets/check-in", () => problem(400, "invalid-ticket-signature", "This QR code's signature does not match.")),
    );
    const user = userEvent.setup();
    withQueries(<DoorPanel />);
    await user.type(screen.getByLabelText(/scan a pass/i), "NCT-AAAA-BBBB-CCCC.forged{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent(/forged or altered qr/i);
  });
});
