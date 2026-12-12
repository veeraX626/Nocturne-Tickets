import { describe, expect, it } from "vitest";

import { compose, type BookingFacts } from "../../src/notifications/templates.js";

const settings = { publicWebUrl: "https://nocturne.test", timeZone: "Asia/Kolkata" };

const facts = (overrides: Partial<BookingFacts> = {}): BookingFacts => ({
  guestName: "Mira Kapoor",
  reference: "K7QF-2MXD",
  eventName: "Ragas After Midnight",
  venue: "Tata Theatre, NCPA, Mumbai",
  startsAt: new Date("2027-02-15T14:00:00Z"), // 7:30 pm in Mumbai
  tickets: 2,
  totalPaise: 250_000,
  card: { brand: "visa", last4: "4242" },
  refundedPaise: 0,
  refundPending: false,
  ...overrides,
});

describe("notification templates", () => {
  it("welcomes a new guest by name, with a link to the programme", () => {
    const message = compose("welcome", { guestName: "Mira Kapoor" }, settings);
    expect(message.inApp.title).toBe("Welcome to Nocturne");
    expect(message.email.subject).toBe("Welcome to Nocturne, Mira");
    expect(message.email.text).toContain("https://nocturne.test/");
    expect(message.email.html).toContain("Mira Kapoor");
  });

  it("confirms a booking with everything needed at the door, in Indian time", () => {
    const message = compose("booking_confirmed", facts(), settings);
    expect(message.inApp.title).toBe("Booking K7QF-2MXD confirmed");
    expect(message.inApp.body).toContain("2 tickets for Ragas After Midnight");
    expect(message.email.subject).toBe("Your tickets for Ragas After Midnight · K7QF-2MXD");
    for (const part of ["K7QF-2MXD", "Tata Theatre, NCPA, Mumbai", "Monday 15 February 2027", "7:30 pm", "₹2,500", "Visa •••• 4242"]) {
      expect(message.email.text).toContain(part);
      expect(message.email.html).toContain(part);
    }
    expect(message.email.text).toContain("https://nocturne.test/tickets");
  });

  it("says a free booking cost nothing and names no card", () => {
    const message = compose("booking_confirmed", facts({ totalPaise: 0, card: null }), settings);
    expect(message.email.text).toContain("Free");
    expect(message.email.text).not.toContain("••••");
  });

  it("explains an expired hold: seats back on sale, nothing charged", () => {
    const message = compose("hold_expired", facts({ card: null }), settings);
    expect(message.inApp.title).toBe("Your hold on Ragas After Midnight ran out");
    expect(message.inApp.body).toMatch(/nothing was charged/i);
    expect(message.email.subject).toContain("ran out");
  });

  it("says whether a cancelled booking is being refunded", () => {
    const paid = compose("booking_cancelled", facts({ refundPending: true }), settings);
    expect(paid.inApp.body).toContain("₹2,500 is being refunded to Visa •••• 4242");
    const unpaid = compose("booking_cancelled", facts({ card: null }), settings);
    expect(unpaid.inApp.body).toMatch(/nothing was charged/i);
  });

  it("confirms a refund with the amount and the card", () => {
    const message = compose("refund_issued", facts({ refundedPaise: 250_000 }), settings);
    expect(message.inApp.title).toBe("Refund of ₹2,500 sent");
    expect(message.inApp.body).toContain("Visa •••• 4242");
    expect(message.email.subject).toBe("Refund of ₹2,500 for booking K7QF-2MXD");
  });

  it("tells guests when the organiser withdraws an event", () => {
    const message = compose("event_withdrawn", facts({ refundPending: true }), settings);
    expect(message.inApp.title).toBe("Ragas After Midnight has been cancelled");
    expect(message.inApp.body).toContain("₹2,500 will be refunded");
  });

  it("escapes anything typed by people before it goes into HTML", () => {
    const message = compose("booking_confirmed", facts({ eventName: `<script>alert("x")</script> & co`, guestName: "<b>Mira</b>" }), settings);
    expect(message.email.html).not.toContain("<script>");
    expect(message.email.html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; co");
    expect(message.email.html).not.toContain("<b>Mira</b>");
    expect(message.email.text).toContain(`<script>alert("x")</script> & co`); // plain text needs no escaping
  });

  it("writes a complete HTML document with a plain-text twin", () => {
    const message = compose("booking_confirmed", facts(), settings);
    expect(message.email.html).toMatch(/^<!doctype html>/i);
    expect(message.email.html).toContain('lang="en"');
    expect(message.email.text.length).toBeGreaterThan(80);
  });
});
