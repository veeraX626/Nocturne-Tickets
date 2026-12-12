/**
 * Failures the client can act on, as RFC 9457 "problem details".
 *
 * Services throw these and never touch HTTP; the error-handling middleware
 * turns them into application/problem+json responses. The `slug` becomes the
 * stable `type` (urn:nocturne:problem:<slug>) the web app branches on.
 */
export class Problem extends Error {
  constructor(
    readonly status: number,
    readonly slug: string,
    detail: string,
    readonly extensions: Record<string, unknown> = {},
    readonly headers: Record<string, string> = {},
  ) {
    super(detail);
    this.name = "Problem";
  }

  get detail(): string {
    return this.message;
  }
}

export interface FieldError {
  field: string;
  message: string;
}

export const problems = {
  badRequest: (slug: string, detail: string) => new Problem(400, slug, detail),
  invalid: (detail: string, errors: FieldError[] = [], slug = "invalid-request") =>
    new Problem(422, slug, detail, errors.length > 0 ? { errors } : {}),
  unauthenticated: (detail: string) =>
    new Problem(401, "unauthenticated", detail, {}, { "WWW-Authenticate": "Bearer" }),
  forbidden: (detail: string) => new Problem(403, "forbidden", detail),
  notFound: (detail: string) => new Problem(404, "not-found", detail),
  conflict: (slug: string, detail: string, extensions: Record<string, unknown> = {}) =>
    new Problem(409, slug, detail, extensions),
  paymentRequired: (slug: string, detail: string, extensions: Record<string, unknown> = {}) =>
    new Problem(402, slug, detail, extensions),
  tooManyAttempts: (detail: string, retryAfterSeconds: number) =>
    new Problem(429, "too-many-attempts", detail, { retry_after: retryAfterSeconds }, {
      "Retry-After": String(retryAfterSeconds),
    }),
  unavailable: (slug: string, detail: string) => new Problem(503, slug, detail),
  badGateway: (slug: string, detail: string) => new Problem(502, slug, detail),
};
