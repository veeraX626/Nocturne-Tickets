import { describe, expect, it } from "vitest";

import { loadConfig } from "../../src/config/env.js";
import { sslFor } from "../../src/db/pool.js";
import { QrSigner } from "../../src/security/qr-signer.js";

const base = {
  DATABASE_URL: "postgresql://u:p@localhost:5432/nocturne",
  JWT_SECRET: "a-development-secret-of-reasonable-length",
};

describe("deployment configuration", () => {
  it("treats blank variables (empty fields in a dashboard) as unset", () => {
    const config = loadConfig({ ...base, CORS_ORIGIN: "", SMTP_HOST: "", RAZORPAY_KEY_ID: " ", PAYMENT_GATEWAY: "", HOLD_MINUTES: "" });
    expect(config.corsOrigins).toEqual(["http://localhost:5173", "http://localhost:5174"]);
    expect(config.email.transport).toBe("file");
    expect(config.payments.gateway).toBe("sandbox");
    expect(config.payments.razorpay.keyId).toBeUndefined();
  });

  it("parses several comma-separated browser origins", () => {
    const config = loadConfig({ ...base, CORS_ORIGIN: "https://nocturne-web.onrender.com, https://nocturne.app" });
    expect(config.corsOrigins).toEqual(["https://nocturne-web.onrender.com", "https://nocturne.app"]);
  });

  it("builds an SMTP URL from SMTP_HOST, SMTP_USER and SMTP_PASS and switches to SMTP", () => {
    const config = loadConfig({ ...base, SMTP_HOST: "smtp.example.com", SMTP_USER: "me@example.com", SMTP_PASS: "p@ss" });
    expect(config.email).toMatchObject({ transport: "smtp", smtpUrl: "smtp://me%40example.com:p%40ss@smtp.example.com:587" });
    expect(loadConfig({ ...base, SMTP_HOST: "smtp.example.com", SMTP_PORT: "465" }).email.smtpUrl).toBe("smtps://smtp.example.com:465");
  });

  it("takes the web app's address from PUBLIC_WEB_URL or APP_BASE_URL", () => {
    expect(loadConfig({ ...base, APP_BASE_URL: "https://nocturne-web.onrender.com/" }).payments.publicWebUrl).toBe("https://nocturne-web.onrender.com");
    expect(loadConfig(base).payments.publicWebUrl).toBe("http://localhost:5174");
  });

  it("accepts Razorpay as the gateway without failing boot when keys are blank", () => {
    const config = loadConfig({ ...base, PAYMENT_GATEWAY: "razorpay", RAZORPAY_KEY_ID: "", RAZORPAY_KEY_SECRET: "" });
    expect(config.payments.gateway).toBe("razorpay");
  });

  it("requires a real QR_SECRET in production and derives one elsewhere", () => {
    const production = { ...base, NODE_ENV: "production", JWT_SECRET: "x".repeat(40) };
    expect(() => loadConfig(production)).toThrow(/QR_SECRET/);
    expect(loadConfig({ ...production, QR_SECRET: "q".repeat(32) }).qrSecret).toBe("q".repeat(32));
    expect(loadConfig(base).qrSecret).toMatch(/^[0-9a-f]{64}$/);
  });

  it("uses TLS for Render and sslmode=require databases only", () => {
    expect(sslFor("postgresql://u:p@dpg-abc.oregon-postgres.render.com/db")).toEqual({ rejectUnauthorized: false });
    expect(sslFor("postgresql://u:p@db.example.com/db?sslmode=require")).toEqual({ rejectUnauthorized: false });
    expect(sslFor("postgresql://postgres:postgres@localhost:5432/nocturne")).toBe(false);
    expect(sslFor("postgresql://u:p@dpg-abc-a/db")).toBe(false); // Render's internal URL is plain
  });
});

describe("QR signer", () => {
  const signer = new QrSigner("unit-test-secret");
  const code = "NCT-K7QF-2MXD-9PRT";

  it("reads back its own signed tokens and bare codes", () => {
    expect(signer.read(signer.token(code))).toEqual({ kind: "signed", ticketCode: code });
    expect(signer.read(" nct-k7qf-2mxd-9prt ")).toEqual({ kind: "code", ticketCode: code });
  });

  it("spots forged signatures and edited codes", () => {
    const [, signature] = signer.token(code).split(".");
    expect(signer.read(`NCT-K7QF-2MXD-9PRA.${signature}`)).toEqual({ kind: "tampered" });
    expect(signer.read(new QrSigner("another-secret").token(code))).toEqual({ kind: "tampered" });
    expect(signer.read("not a ticket")).toEqual({ kind: "unreadable" });
  });
});
