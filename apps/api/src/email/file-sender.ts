/**
 * Development transport: writes each email as an .eml file instead of
 * sending it. Open one in any mail client to see exactly what a guest gets.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import nodemailer, { type Transporter } from "nodemailer";
import type StreamTransport from "nodemailer/lib/stream-transport/index.js";

import { toMail } from "./message.js";
import type { EmailSender, OutgoingEmail } from "./sender.js";

export class FileEmailSender implements EmailSender {
  readonly name = "file";
  private readonly transport: Transporter<StreamTransport.SentMessageInfo>;

  constructor(
    private readonly dir: string,
    private readonly from: string,
  ) {
    this.transport = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "unix" });
  }

  async send(email: OutgoingEmail): Promise<{ messageId: string }> {
    const info = await this.transport.sendMail(toMail(email, this.from));
    await mkdir(this.dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const id = info.messageId.replace(/[^A-Za-z0-9]/g, "").slice(0, 24);
    await writeFile(join(this.dir, `${stamp}-${id}.eml`), info.message as Buffer);
    return { messageId: info.messageId };
  }
}
