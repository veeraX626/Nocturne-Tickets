/**
 * What Nocturne says when something happens to a guest's booking: a short
 * in-app notification and an email (HTML with a plain-text twin). Pure
 * functions of the facts, so they are easy to test and to change.
 *
 * Everything a person typed (event names, venues, guest names) is escaped
 * before it goes into HTML. Times are shown in the house's time zone.
 */
import { formatRupees } from "../domain/money.js";
import type { NotificationKind } from "../domain/notification.js";

export interface TemplateSettings {
  publicWebUrl: string;
  /** IANA zone the programme runs in, e.g. Asia/Kolkata. */
  timeZone: string;
}

export interface WelcomeFacts {
  guestName: string;
}

export interface BookingFacts {
  guestName: string;
  reference: string;
  eventName: string;
  venue: string;
  startsAt: Date;
  tickets: number;
  totalPaise: number;
  card: { brand: string | null; last4: string } | null;
  /** How much has been refunded so far. */
  refundedPaise: number;
  /** A refund has been decided but not yet made. */
  refundPending: boolean;
}

export interface Message {
  inApp: { title: string; body: string };
  email: { subject: string; text: string; html: string };
}

type FactsFor<K extends NotificationKind> = K extends "welcome" ? WelcomeFacts : BookingFacts;

// -- small helpers -------------------------------------------------------------

export const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;
const trimSlash = (url: string) => url.replace(/\/+$/, "");

const BRANDS: Record<string, string> = { visa: "Visa", mastercard: "Mastercard", amex: "American Express", rupay: "RuPay", discover: "Discover" };
export const cardLabel = (card: BookingFacts["card"]): string =>
  card ? `${card.brand ? (BRANDS[card.brand] ?? card.brand) : "Card"} •••• ${card.last4}` : "your card";

/** "Monday 15 February 2027" and "7:30 pm", in the house's time zone. */
export function formatMoment(at: Date, timeZone: string): { day: string; shortDay: string; time: string } {
  const parts = (options: Intl.DateTimeFormatOptions) =>
    Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone, ...options }).formatToParts(at).map((p) => [p.type, p.value]));
  const d = parts({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const s = parts({ weekday: "short", day: "numeric", month: "short" });
  const t = parts({ hour: "numeric", minute: "2-digit", hour12: true });
  return {
    day: `${d.weekday} ${d.day} ${d.month} ${d.year}`,
    shortDay: `${s.weekday} ${s.day} ${s.month}`,
    time: `${t.hour}:${t.minute} ${String(t.dayPeriod).toLowerCase()}`,
  };
}

// -- the email shell -------------------------------------------------------------

const C = { velvet: "#170c11", stalls: "#21141a", box: "#2c1c24", seam: "#3e2a33", cream: "#f5ece1", haze: "#bfaea5", footlight: "#ffb547", ink: "#24130a" };
const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

interface Shell {
  preheader: string;
  heading: string;
  intro: string; // already-escaped HTML
  details?: [string, string][]; // plain label/value pairs, escaped here
  reference?: string;
  action: { label: string; href: string };
  footnote: string; // plain text, escaped here
}

function emailHtml(s: Shell): string {
  const rows = (s.details ?? [])
    .map(
      ([label, value]) => `
        <tr>
          <td style="padding:6px 0;color:${C.ink};opacity:.7;font:14px ${SANS};">${escapeHtml(label)}</td>
          <td style="padding:6px 0;color:${C.ink};font:600 14px ${SANS};text-align:right;">${escapeHtml(value)}</td>
        </tr>`,
    )
    .join("");
  const ticket =
    s.details || s.reference
      ? `
      <tr><td style="padding:0 32px 8px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.cream};border-radius:20px;">
          ${rows ? `<tr><td style="padding:20px 24px 12px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table></td></tr>` : ""}
          ${
            s.reference
              ? `<tr><td style="padding:14px 24px 22px;border-top:2px dashed ${C.velvet}33;text-align:center;">
                  <div style="color:${C.ink};opacity:.65;font:12px ${SANS};">Reference</div>
                  <div style="color:${C.ink};font:600 28px ${SANS};letter-spacing:4px;">${escapeHtml(s.reference)}</div>
                </td></tr>`
              : ""
          }
        </table>
      </td></tr>`
      : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>${escapeHtml(s.heading)}</title>
</head>
<body style="margin:0;padding:0;background:${C.velvet};">
<div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(s.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.velvet};">
  <tr><td align="center" style="padding:32px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${C.stalls};border:1px solid ${C.seam};border-radius:28px;">
      <tr><td style="padding:28px 32px 0;">
        <div style="color:${C.footlight};font:600 13px ${SANS};letter-spacing:3px;text-transform:uppercase;">&#9790; Nocturne</div>
      </td></tr>
      <tr><td style="padding:18px 32px 8px;">
        <h1 style="margin:0;color:${C.cream};font:400 34px/1.1 ${SERIF};">${escapeHtml(s.heading)}</h1>
      </td></tr>
      <tr><td style="padding:8px 32px 24px;color:${C.haze};font:16px/1.55 ${SANS};">${s.intro}</td></tr>
      ${ticket}
      <tr><td style="padding:24px 32px 8px;">
        <a href="${escapeHtml(s.action.href)}" style="display:inline-block;background:${C.footlight};color:${C.ink};font:600 16px ${SANS};text-decoration:none;padding:14px 28px;border-radius:999px;">${escapeHtml(s.action.label)}</a>
      </td></tr>
      <tr><td style="padding:20px 32px 30px;color:${C.haze};opacity:.8;font:13px/1.5 ${SANS};">${escapeHtml(s.footnote)}</td></tr>
    </table>
    <div style="padding:18px;color:${C.haze};opacity:.6;font:12px ${SANS};">You are receiving this because you have a Nocturne account.</div>
  </td></tr>
</table>
</body>
</html>`;
}

function emailText(s: { greeting: string; lines: string[]; details?: [string, string][]; reference?: string; action: { label: string; href: string }; footnote: string }): string {
  return [
    s.greeting,
    "",
    ...s.lines,
    ...(s.details ? ["", ...s.details.map(([label, value]) => `${label}: ${value}`)] : []),
    ...(s.reference ? ["", `Reference: ${s.reference}`] : []),
    "",
    `${s.action.label}: ${s.action.href}`,
    "",
    s.footnote,
    "",
    "Nocturne",
  ].join("\n");
}

// -- the messages ----------------------------------------------------------------------

function bookingDetails(f: BookingFacts, settings: TemplateSettings, extra: [string, string][] = []): [string, string][] {
  const when = formatMoment(f.startsAt, settings.timeZone);
  return [
    ["Event", f.eventName],
    ["When", `${when.day}, ${when.time}`],
    ["Where", f.venue],
    ["Tickets", String(f.tickets)],
    ["Total", f.totalPaise === 0 ? "Free" : formatRupees(f.totalPaise)],
    ...extra,
  ];
}

function build(
  settings: TemplateSettings,
  parts: {
    inApp: { title: string; body: string };
    subject: string;
    guestName: string;
    heading: string;
    lines: string[];
    details?: [string, string][];
    reference?: string;
    action: { label: string; path: string };
    footnote: string;
  },
): Message {
  const action = { label: parts.action.label, href: `${trimSlash(settings.publicWebUrl)}${parts.action.path}` };
  return {
    inApp: parts.inApp,
    email: {
      subject: parts.subject,
      text: emailText({
        greeting: `Hello ${parts.guestName},`,
        lines: parts.lines,
        ...(parts.details ? { details: parts.details } : {}),
        ...(parts.reference ? { reference: parts.reference } : {}),
        action,
        footnote: parts.footnote,
      }),
      html: emailHtml({
        preheader: parts.inApp.body,
        heading: parts.heading,
        intro: [`Hello ${escapeHtml(parts.guestName)},`, ...parts.lines.map(escapeHtml)].join("<br><br>"),
        ...(parts.details ? { details: parts.details } : {}),
        ...(parts.reference ? { reference: parts.reference } : {}),
        action,
        footnote: parts.footnote,
      }),
    },
  };
}

const MESSAGES: { [K in NotificationKind]: (facts: FactsFor<K>, settings: TemplateSettings) => Message } = {
  welcome: (f, settings) =>
    build(settings, {
      inApp: { title: "Welcome to Nocturne", body: "Pick something from the programme. Your tickets will appear in My tickets." },
      subject: `Welcome to Nocturne, ${firstName(f.guestName)}`,
      guestName: f.guestName,
      heading: "Welcome to Nocturne",
      lines: [
        "Your account is ready. Concerts, plays, matches, workshops and festivals are on the programme, and booking takes a couple of taps.",
        "We'll write to you whenever something happens to a booking: when it's confirmed, cancelled or refunded.",
      ],
      action: { label: "See what's on", path: "/" },
      footnote: "If you didn't create this account, you can ignore this email.",
    }),

  booking_confirmed: (f, settings) => {
    const when = formatMoment(f.startsAt, settings.timeZone);
    const paid: [string, string][] = f.card && f.totalPaise > 0 ? [["Paid with", cardLabel(f.card)]] : [];
    return build(settings, {
      inApp: { title: `Booking ${f.reference} confirmed`, body: `${plural(f.tickets, "ticket", "tickets")} for ${f.eventName}, ${when.shortDay}, ${when.time}.` },
      subject: `Your tickets for ${f.eventName} · ${f.reference}`,
      guestName: f.guestName,
      heading: "You're booked",
      lines: [`Your ${plural(f.tickets, "ticket", "tickets")} for ${f.eventName} ${f.tickets === 1 ? "is" : "are"} confirmed. Show the reference below at the door.`],
      details: bookingDetails(f, settings, paid),
      reference: f.reference,
      action: { label: "Open My tickets", path: "/tickets" },
      footnote: "You can cancel from My tickets until the event starts; paid bookings are refunded in full.",
    });
  },

  hold_expired: (f, settings) =>
    build(settings, {
      inApp: {
        title: `Your hold on ${f.eventName} ran out`,
        body: `The ${plural(f.tickets, "seat", "seats")} went back on sale and nothing was charged. Book again if there are seats left.`,
      },
      subject: `Your hold on ${f.eventName} ran out`,
      guestName: f.guestName,
      heading: "Your hold ran out",
      lines: [
        `We held ${plural(f.tickets, "seat", "seats")} for ${f.eventName} while you paid, but the time ran out before the payment went through.`,
        "The seats went back on sale and nothing was charged. If there are still seats, you can book again.",
      ],
      details: bookingDetails(f, settings),
      reference: f.reference,
      action: { label: "Book again", path: "/" },
      footnote: "Seats are held for a few minutes so nobody can buy them while you pay.",
    }),

  booking_cancelled: (f, settings) => {
    const money = f.refundPending ? `${formatRupees(f.totalPaise)} is being refunded to ${cardLabel(f.card)}.` : "Nothing was charged.";
    return build(settings, {
      inApp: { title: `Booking ${f.reference} cancelled`, body: `${plural(f.tickets, "ticket", "tickets")} for ${f.eventName}. ${money}` },
      subject: `Booking ${f.reference} cancelled`,
      guestName: f.guestName,
      heading: "Booking cancelled",
      lines: [`Your booking for ${f.eventName} is cancelled and the seats are back on sale.`, money],
      details: bookingDetails(f, settings),
      reference: f.reference,
      action: { label: "Open My tickets", path: "/tickets" },
      footnote: f.refundPending ? "We'll email you again when the refund has been sent." : "We hope to see you at another show.",
    });
  },

  refund_issued: (f, settings) => {
    const amount = formatRupees(f.refundedPaise);
    return build(settings, {
      inApp: { title: `Refund of ${amount} sent`, body: `To ${cardLabel(f.card)} for booking ${f.reference} (${f.eventName}).` },
      subject: `Refund of ${amount} for booking ${f.reference}`,
      guestName: f.guestName,
      heading: "Your refund is on its way",
      lines: [`We've refunded ${amount} to ${cardLabel(f.card)} for ${f.eventName}.`, "Banks usually show a refund within 5 to 7 working days."],
      details: [
        ["Event", f.eventName],
        ["Refunded", amount],
        ["To", cardLabel(f.card)],
      ],
      reference: f.reference,
      action: { label: "Open My tickets", path: "/tickets" },
      footnote: "If the refund hasn't appeared after 7 working days, contact your bank with the booking reference.",
    });
  },

  payment_failed: (f, settings) =>
    build(settings, {
      inApp: {
        title: `Payment for ${f.eventName} didn't go through`,
        body: `Nothing was charged. Your ${plural(f.tickets, "seat is", "seats are")} still held for a few minutes, so you can try again.`,
      },
      subject: `Your payment for ${f.eventName} didn't go through`,
      guestName: f.guestName,
      heading: "Your payment didn't go through",
      lines: [
        `The payment for ${plural(f.tickets, "seat", "seats")} at ${f.eventName} was declined or not completed, and nothing was charged.`,
        "Your seats are still held for a few minutes. Open My tickets to try again with another method.",
      ],
      details: bookingDetails(f, settings),
      reference: f.reference,
      action: { label: "Try again", path: "/tickets" },
      footnote: "If the hold runs out first, the seats go back on sale and you can book again.",
    }),

  event_withdrawn: (f, settings) => {
    const money = f.refundPending ? `${formatRupees(f.totalPaise)} will be refunded to ${cardLabel(f.card)}.` : "Nothing was charged.";
    return build(settings, {
      inApp: { title: `${f.eventName} has been cancelled`, body: `The organiser cancelled it, so booking ${f.reference} is cancelled. ${money}` },
      subject: `${f.eventName} has been cancelled`,
      guestName: f.guestName,
      heading: "This event has been cancelled",
      lines: [`We're sorry: the organiser has cancelled ${f.eventName}, so your booking is cancelled too.`, money],
      details: bookingDetails(f, settings),
      reference: f.reference,
      action: { label: "Find another event", path: "/" },
      footnote: "You don't need to do anything. Any refund is sent automatically.",
    });
  },
};

export function compose<K extends NotificationKind>(kind: K, facts: FactsFor<K>, settings: TemplateSettings): Message {
  return (MESSAGES[kind] as (facts: FactsFor<K>, settings: TemplateSettings) => Message)(facts, settings);
}
