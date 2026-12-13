import type Mail from "nodemailer/lib/mailer/index.js";

import type { OutgoingEmail } from "./sender.js";

/** The nodemailer message for an outgoing email. Marked as automatic so mail servers don't auto-reply to it. */
export function toMail(email: OutgoingEmail, from: string): Mail.Options {
  return {
    from,
    to: { name: email.to.name, address: email.to.address },
    subject: email.subject,
    text: email.text,
    html: email.html,
    headers: { "Auto-Submitted": "auto-generated", ...email.headers },
  };
}
