import { randomInt } from "node:crypto";

/** valid: not yet used. checked_in: scanned at the door. cancelled: its booking was cancelled. */
export type TicketStatus = "valid" | "checked_in" | "cancelled";

/** One seat of a confirmed booking, with its own code and signed QR token. */
export interface Ticket {
  id: number;
  bookingId: number;
  eventId: number;
  seatNumber: number;
  ticketCode: string;
  qrToken: string;
  status: TicketStatus;
  checkedInAt: Date | null;
  checkedInBy: number | null;
  createdAt: Date;
}

export interface NewTicket {
  bookingId: number;
  eventId: number;
  seatNumber: number;
  ticketCode: string;
  qrToken: string;
}

/** A ticket as the door sees it: with its event and booking. */
export interface TicketAtDoor extends Ticket {
  seats: number;
  reference: string;
  eventName: string;
  eventCode: string;
  guestName: string;
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const block = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

/** A fresh code such as NCT-K7QF-2MXD-9PRT (32^12 possibilities). */
export function newTicketCode(): string {
  return `NCT-${block()}-${block()}-${block()}`;
}

export const TICKET_CODE = /^NCT-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
