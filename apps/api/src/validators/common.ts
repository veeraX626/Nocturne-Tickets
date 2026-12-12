import { z } from "zod";

import { problems, type FieldError } from "../domain/errors.js";

/** A required, trimmed piece of text with field-named messages. */
export const text = (field: string, max: number, min = 1) =>
  z
    .string({ error: (issue) => (issue.input === undefined ? `${field} is required` : `${field} must be text`) })
    .trim()
    .min(min, min === 1 ? `${field} must not be empty` : `${field} must be at least ${min} characters`)
    .max(max, `${field} must be at most ${max} characters`);

/** Parse `input` with `schema`, or throw a 422 problem listing every invalid field. */
export function validate<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;
  const errors: FieldError[] = result.error.issues.flatMap((issue) =>
    issue.code === "unrecognized_keys"
      ? issue.keys.map((key) => ({ field: key, message: `${key} is not a recognised field` }))
      : [{ field: issue.path.map(String).join("."), message: issue.message }],
  );
  const first = errors[0];
  const detail = first ? (first.field ? `${first.field}: ${first.message}` : first.message) : "Invalid request";
  throw problems.invalid(detail, errors);
}
