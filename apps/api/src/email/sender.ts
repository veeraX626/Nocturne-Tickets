/** The port every email transport implements. */
export interface OutgoingEmail {
  to: { address: string; name: string };
  subject: string;
  text: string;
  html: string;
  headers?: Record<string, string>;
}

export interface EmailSender {
  /** "smtp", "file", ... for logs. */
  readonly name: string;
  /** Resolves with the Message-ID once the transport has accepted the email; rejects otherwise. */
  send(email: OutgoingEmail): Promise<{ messageId: string }>;
  close?(): void;
}
