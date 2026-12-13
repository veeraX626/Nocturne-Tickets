import { z } from "zod";

import { text } from "./common.js";

const email = z
  .string({ error: (issue) => (issue.input === undefined ? "email is required" : "email must be text") })
  .trim()
  .toLowerCase()
  .max(254, "email must be at most 254 characters")
  .pipe(z.email("email must be a valid email address"));

export const registrationSchema = z.object({
  full_name: text("full_name", 80),
  email,
  password: z
    .string({ error: (issue) => (issue.input === undefined ? "password is required" : "password must be text") })
    .min(8, "password must be at least 8 characters")
    .max(128, "password must be at most 128 characters"),
});

export const credentialsSchema = z.object({
  email,
  password: z
    .string({ error: (issue) => (issue.input === undefined ? "password is required" : "password must be text") })
    .min(1, "password is required")
    .max(128, "password must be at most 128 characters"),
});
