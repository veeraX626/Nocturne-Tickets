/**
 * Runtime configuration, read once from the environment and validated with Zod.
 *
 * Everything the API needs to know about its surroundings lives here, so the
 * rest of the code receives a typed {@link Config} and never reads process.env.
 */
import { createHash } from "node:crypto";

import { z } from "zod";

const EXAMPLE_SECRET = "change-me-to-a-long-random-secret-in-local-env";

/** "3600", "45s", "30m", "2h" or "1d" as a number of seconds. */
export function parseDuration(raw: string): number {
  const match = /^(\d+)\s*([smhd]?)$/.exec(raw.trim());
  const amount = match ? Number(match[1]) : NaN;
  if (!match || !Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error(`"${raw}" is not a duration; use seconds or a number with s, m, h or d`);
  }
  const unit = { "": 1, s: 1, m: 60, h: 3600, d: 86_400 }[match[2] as "" | "s" | "m" | "h" | "d"];
  return amount * unit;
}

const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? value : undefined));

const whole = (fallback: number, min = 1, max = Number.MAX_SAFE_INTEGER) =>
  z.coerce.number().int().min(min).max(max).default(fallback);

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: whole(4000, 1, 65_535),
    DATABASE_URL: z
      .string({ error: "DATABASE_URL is required: point it at a PostgreSQL database" })
      .trim()
      .min(1, "DATABASE_URL is required: point it at a PostgreSQL database")
      .refine((url) => /^postgres(ql)?:\/\//.test(url), {
        message: "DATABASE_URL must be a PostgreSQL URL (postgresql://...); in-memory and file databases are not supported",
      }),
    JWT_SECRET: z.string({ error: "JWT_SECRET is required" }).min(16, "JWT_SECRET must be at least 16 characters"),
    JWT_EXPIRES_IN: z.string().default("1d"),
    CORS_ORIGIN: z.string().default("http://localhost:5173,http://localhost:5174"),
    BCRYPT_ROUNDS: whole(12, 4, 15),
    LOGIN_ATTEMPTS: whole(10),
    LOGIN_WINDOW_SECONDS: whole(900),
    TRUST_PROXY: z.string().default("loopback"),
    SEED_ADMIN_EMAIL: optionalText,
    SEED_ADMIN_PASSWORD: optionalText,
    SEED_ADMIN_NAME: z.string().trim().default("House Manager"),
    PAYMENT_GATEWAY: z.enum(["sandbox", "stripe", "razorpay"]).default("sandbox"),
    PAYMENT_CURRENCY: z.string().trim().toLowerCase().length(3).default("inr"),
    HOLD_MINUTES: whole(5, 1, 60),
    HOLD_SWEEP_SECONDS: whole(30, 1, 3600),
    // Where the web app lives (links in emails, payment returns). APP_BASE_URL is accepted too.
    PUBLIC_WEB_URL: z.string().trim().url().optional(),
    APP_BASE_URL: z.string().trim().url().optional(),
    STRIPE_SECRET_KEY: optionalText,
    STRIPE_WEBHOOK_SECRET: optionalText,
    RAZORPAY_KEY_ID: optionalText,
    RAZORPAY_KEY_SECRET: optionalText,
    RAZORPAY_WEBHOOK_SECRET: optionalText,
    QR_SECRET: optionalText,
    DISPLAY_TIME_ZONE: z
      .string()
      .trim()
      .default("Asia/Kolkata")
      .refine((zone) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: zone });
          return true;
        } catch {
          return false;
        }
      }, "DISPLAY_TIME_ZONE must be an IANA time zone such as Asia/Kolkata"),
    EMAIL_TRANSPORT: z.enum(["file", "smtp"], { error: "EMAIL_TRANSPORT must be file or smtp" }).optional(),
    SMTP_HOST: optionalText,
    SMTP_PORT: whole(587, 1, 65_535),
    SMTP_USER: optionalText,
    SMTP_PASS: optionalText,
    SMTP_URL: optionalText.refine((url) => url === undefined || /^smtps?:\/\/[^\s/]+/.test(url), {
      message: "SMTP_URL must look like smtp://user:pass@host:587 or smtps://user:pass@host:465",
    }),
    EMAIL_FROM: z
      .string()
      .trim()
      .default("Nocturne <tickets@nocturne.local>")
      .refine((from) => /^(?:[^<>]+<[^\s@<>]+@[^\s@<>]+>|[^\s@<>]+@[^\s@<>]+)$/.test(from), {
        message: "EMAIL_FROM must be an address such as tickets@nocturne.app or Nocturne <tickets@nocturne.app>",
      }),
    EMAIL_OUTBOX_DIR: z.string().trim().min(1).default("outbox"),
    EMAIL_DISPATCH_SECONDS: whole(5, 1, 3600),
    EMAIL_MAX_ATTEMPTS: whole(6, 1, 20),
  })
  .superRefine((env, ctx) => {
    if (env.EMAIL_TRANSPORT === "smtp" && !env.SMTP_URL && !env.SMTP_HOST) {
      ctx.addIssue({ code: "custom", path: ["SMTP_URL"], message: "EMAIL_TRANSPORT=smtp needs SMTP_URL or SMTP_HOST" });
    }
    if (env.NODE_ENV === "production" && (!env.QR_SECRET || env.QR_SECRET.length < 32)) {
      ctx.addIssue({
        code: "custom",
        path: ["QR_SECRET"],
        message: "QR_SECRET must be at least 32 random characters in production: it signs every ticket's QR code",
      });
    }
    if (env.NODE_ENV === "production" && (env.JWT_SECRET.length < 32 || env.JWT_SECRET === EXAMPLE_SECRET)) {
      ctx.addIssue({
        code: "custom",
        path: ["JWT_SECRET"],
        message: "JWT_SECRET must be at least 32 random characters in production, not the example value",
      });
    }
    if (env.PAYMENT_GATEWAY === "stripe" && (!env.STRIPE_SECRET_KEY || !env.STRIPE_WEBHOOK_SECRET)) {
      ctx.addIssue({
        code: "custom",
        path: ["STRIPE_SECRET_KEY"],
        message: "PAYMENT_GATEWAY=stripe needs STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET",
      });
    }
  });

export interface Config {
  env: "development" | "test" | "production";
  port: number;
  databaseUrl: string;
  jwt: { secret: string; expiresInSeconds: number };
  corsOrigins: string[];
  bcryptRounds: number;
  login: { attempts: number; windowSeconds: number };
  trustProxy: string;
  seedAdmin: { email: string | undefined; password: string | undefined; name: string };
  payments: {
    gateway: "sandbox" | "stripe" | "razorpay";
    currency: string;
    holdMinutes: number;
    sweepSeconds: number;
    publicWebUrl: string;
    stripeSecretKey: string | undefined;
    stripeWebhookSecret: string | undefined;
    razorpay: { keyId: string | undefined; keySecret: string | undefined; webhookSecret: string | undefined };
  };
  /** Signs ticket QR codes. */
  qrSecret: string;
  notifications: { timeZone: string };
  email: {
    transport: "file" | "smtp";
    smtpUrl: string | undefined;
    from: string;
    outboxDir: string;
    dispatchSeconds: number;
    maxAttempts: number;
  };
}

/** Validate the environment. Throws one readable error listing every problem. */
export function loadConfig(raw: Record<string, string | undefined> = process.env): Config {
  // A variable set to "" (a blank field in a hosting dashboard) counts as unset.
  const source = Object.fromEntries(Object.entries(raw).filter(([, value]) => value !== undefined && value.trim() !== ""));
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((issue) => `  - ${issue.path.join(".") || "env"}: ${issue.message}`);
    throw new Error(`Invalid configuration:\n${lines.join("\n")}`);
  }
  const env = parsed.data;
  // SMTP_HOST + SMTP_USER + SMTP_PASS is the same as an SMTP_URL (port 465 means implicit TLS).
  const smtpUrl =
    env.SMTP_URL ??
    (env.SMTP_HOST
      ? `${env.SMTP_PORT === 465 ? "smtps" : "smtp"}://${env.SMTP_USER ? `${encodeURIComponent(env.SMTP_USER)}:${encodeURIComponent(env.SMTP_PASS ?? "")}@` : ""}${env.SMTP_HOST}:${env.SMTP_PORT}`
      : undefined);
  return {
    env: env.NODE_ENV,
    port: env.PORT,
    databaseUrl: env.DATABASE_URL,
    jwt: { secret: env.JWT_SECRET, expiresInSeconds: parseDuration(env.JWT_EXPIRES_IN) },
    corsOrigins: env.CORS_ORIGIN.split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
    bcryptRounds: env.BCRYPT_ROUNDS,
    login: { attempts: env.LOGIN_ATTEMPTS, windowSeconds: env.LOGIN_WINDOW_SECONDS },
    trustProxy: env.TRUST_PROXY,
    seedAdmin: { email: env.SEED_ADMIN_EMAIL, password: env.SEED_ADMIN_PASSWORD, name: env.SEED_ADMIN_NAME },
    payments: {
      gateway: env.PAYMENT_GATEWAY,
      currency: env.PAYMENT_CURRENCY,
      holdMinutes: env.HOLD_MINUTES,
      sweepSeconds: env.HOLD_SWEEP_SECONDS,
      publicWebUrl: (env.PUBLIC_WEB_URL ?? env.APP_BASE_URL ?? "http://localhost:5174").replace(/\/$/, ""),
      stripeSecretKey: env.STRIPE_SECRET_KEY,
      stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET,
      razorpay: { keyId: env.RAZORPAY_KEY_ID, keySecret: env.RAZORPAY_KEY_SECRET, webhookSecret: env.RAZORPAY_WEBHOOK_SECRET },
    },
    // Outside production a stable secret is derived from the JWT key, so local QR codes keep working.
    qrSecret: env.QR_SECRET ?? createHash("sha256").update(`nocturne-qr:${env.JWT_SECRET}`).digest("hex"),
    notifications: { timeZone: env.DISPLAY_TIME_ZONE },
    email: {
      transport: env.EMAIL_TRANSPORT ?? (smtpUrl ? "smtp" : "file"),
      smtpUrl,
      from: env.EMAIL_FROM,
      outboxDir: env.EMAIL_OUTBOX_DIR,
      dispatchSeconds: env.EMAIL_DISPATCH_SECONDS,
      maxAttempts: env.EMAIL_MAX_ATTEMPTS,
    },
  };
}
