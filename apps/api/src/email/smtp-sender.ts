/** Sends through any SMTP server: Mailpit in development, a provider (SES, Postmark, Mailgun...) in production. */
import nodemailer, { type Transporter } from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport/index.js";

import { toMail } from "./message.js";
import type { EmailSender, OutgoingEmail } from "./sender.js";

/** smtp://user:pass@host:587 (STARTTLS when offered) or smtps://user:pass@host:465 (TLS from the start). */
export function smtpOptions(url: string, timeoutMs: number): SMTPTransport.Options {
  const parsed = new URL(url);
  const secure = parsed.protocol === "smtps:";
  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : secure ? 465 : 587,
    secure,
    ...(parsed.username ? { auth: { user: decodeURIComponent(parsed.username), pass: decodeURIComponent(parsed.password) } } : {}),
    connectionTimeout: timeoutMs,
    greetingTimeout: timeoutMs,
    socketTimeout: timeoutMs * 3,
  };
}

export class SmtpEmailSender implements EmailSender {
  readonly name = "smtp";
  private readonly transport: Transporter<SMTPTransport.SentMessageInfo>;

  constructor(
    url: string,
    private readonly from: string,
    options: { timeoutMs?: number } = {},
  ) {
    this.transport = nodemailer.createTransport(smtpOptions(url, options.timeoutMs ?? 10_000));
  }

  async send(email: OutgoingEmail): Promise<{ messageId: string }> {
    const info = await this.transport.sendMail(toMail(email, this.from));
    if (info.rejected.length > 0) throw new Error(`The SMTP server refused ${info.rejected.join(", ")}`);
    return { messageId: info.messageId };
  }

  close(): void {
    this.transport.close();
  }
}
