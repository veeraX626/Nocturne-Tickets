/**
 * Signs ticket codes for QR passes: the QR holds "<ticket_code>.<signature>",
 * where the signature is HMAC-SHA256(QR_SECRET, ticket_code) in base64url.
 * A forged or edited code fails verification before the database is asked.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

import { TICKET_CODE } from "../domain/ticket.js";

export type QrReading =
  | { kind: "signed"; ticketCode: string }
  | { kind: "code"; ticketCode: string }
  | { kind: "tampered" }
  | { kind: "unreadable" };

export class QrSigner {
  constructor(private readonly secret: string) {}

  private sign(ticketCode: string): string {
    return createHmac("sha256", this.secret).update(ticketCode).digest("base64url");
  }

  token(ticketCode: string): string {
    return `${ticketCode}.${this.sign(ticketCode)}`;
  }

  /**
   * What the door scanned or typed: a full QR payload (checked against its
   * signature), or a bare ticket code typed from a printed pass.
   */
  read(raw: string): QrReading {
    const text = raw.trim();
    const dot = text.indexOf(".");
    if (dot === -1) {
      const code = text.toUpperCase();
      return TICKET_CODE.test(code) ? { kind: "code", ticketCode: code } : { kind: "unreadable" };
    }
    const code = text.slice(0, dot);
    const given = Buffer.from(text.slice(dot + 1));
    if (!TICKET_CODE.test(code)) return { kind: "unreadable" };
    const expected = Buffer.from(this.sign(code));
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { kind: "tampered" };
    return { kind: "signed", ticketCode: code };
  }
}
