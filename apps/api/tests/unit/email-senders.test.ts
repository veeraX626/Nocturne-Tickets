import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { FileEmailSender } from "../../src/email/file-sender.js";
import { SmtpEmailSender } from "../../src/email/smtp-sender.js";
import { startSmtpServer } from "../support/email.js";

const FROM = "Nocturne <tickets@nocturne.test>";
const email = {
  to: { address: "mira@example.com", name: "Mira Kapoor" },
  subject: "Your tickets for Lantern",
  text: "Hello Mira, booking K7QF-2MXD is confirmed.",
  html: "<!doctype html><html><body><p>Hello Mira, booking K7QF-2MXD is confirmed.</p></body></html>",
  headers: { "X-Nocturne-Email": "42" },
};

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

describe("SmtpEmailSender", () => {
  it("delivers a multipart message to the recipient over SMTP", async () => {
    const smtp = await startSmtpServer();
    cleanups.push(smtp.close);
    const sender = new SmtpEmailSender(smtp.url, FROM);
    cleanups.push(async () => sender.close());

    const { messageId } = await sender.send(email);
    expect(messageId).toMatch(/^<.+@.+>$/);
    expect(smtp.received).toHaveLength(1);
    const [message] = smtp.received;
    expect(message!.from).toBe("tickets@nocturne.test");
    expect(message!.to).toEqual(["mira@example.com"]);
    expect(message!.raw).toContain("Subject: Your tickets for Lantern");
    expect(message!.raw).toContain('To: "Mira Kapoor" <mira@example.com>');
    expect(message!.raw).toContain("X-Nocturne-Email: 42");
    expect(message!.raw).toContain("Auto-Submitted: auto-generated");
    expect(message!.raw).toMatch(/Content-Type: text\/plain/);
    expect(message!.raw).toMatch(/Content-Type: text\/html/);
  });

  it("fails loudly when the server refuses the recipient", async () => {
    const smtp = await startSmtpServer({ rejectRecipient: "mira@example.com" });
    cleanups.push(smtp.close);
    const sender = new SmtpEmailSender(smtp.url, FROM);
    cleanups.push(async () => sender.close());
    await expect(sender.send(email)).rejects.toThrow(/550|No such mailbox/);
  });

  it("fails when no server is listening", async () => {
    const sender = new SmtpEmailSender("smtp://127.0.0.1:1", FROM, { timeoutMs: 2000 });
    cleanups.push(async () => sender.close());
    await expect(sender.send(email)).rejects.toThrow();
  });
});

describe("FileEmailSender", () => {
  it("writes each email as an .eml file you can open in a mail client", async () => {
    const dir = await mkdtemp(join(tmpdir(), "nocturne-outbox-"));
    cleanups.push(() => rm(dir, { recursive: true, force: true }));
    const sender = new FileEmailSender(join(dir, "nested"), FROM);

    const { messageId } = await sender.send(email);
    const files = await readdir(join(dir, "nested"));
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/\.eml$/);
    const raw = await readFile(join(dir, "nested", files[0]!), "utf8");
    expect(raw).toContain(`Message-ID: ${messageId}`);
    expect(raw).toContain("Subject: Your tickets for Lantern");
    expect(raw).toContain("From: Nocturne <tickets@nocturne.test>");
    expect(raw).toMatch(/Content-Type: text\/html/);
  });
});
