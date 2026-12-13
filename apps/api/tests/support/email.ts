import type { AddressInfo } from "node:net";

import { SMTPServer } from "smtp-server";

import type { EmailSender, OutgoingEmail } from "../../src/email/sender.js";

/** Records what it was asked to send; can be told to fail or to be slow. */
export class RecordingSender implements EmailSender {
  readonly name = "recording";
  sent: OutgoingEmail[] = [];
  failWith: string | null = null;
  delayMs = 0;

  async send(email: OutgoingEmail): Promise<{ messageId: string }> {
    if (this.delayMs) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    if (this.failWith) throw new Error(this.failWith);
    this.sent.push(email);
    return { messageId: `<test-${this.sent.length}@nocturne.test>` };
  }
}

export interface Received {
  from: string | undefined;
  to: string[];
  raw: string;
}

/** A real SMTP server on a spare port, keeping every message it accepts. */
export async function startSmtpServer(options: { rejectRecipient?: string } = {}) {
  const received: Received[] = [];
  const server = new SMTPServer({
    authOptional: true,
    disabledCommands: ["STARTTLS", "AUTH"],
    logger: false,
    onRcptTo(address, _session, callback) {
      if (address.address === options.rejectRecipient) {
        const error = new Error("No such mailbox") as Error & { responseCode: number };
        error.responseCode = 550;
        return callback(error);
      }
      callback();
    },
    onData(stream, session, callback) {
      let raw = "";
      stream.setEncoding("utf8");
      stream.on("data", (chunk: string) => (raw += chunk));
      stream.on("end", () => {
        received.push({
          from: session.envelope.mailFrom ? session.envelope.mailFrom.address : undefined,
          to: session.envelope.rcptTo.map((r) => r.address),
          raw,
        });
        callback();
      });
    },
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.server.address() as AddressInfo).port;
  return {
    url: `smtp://127.0.0.1:${port}`,
    received,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
