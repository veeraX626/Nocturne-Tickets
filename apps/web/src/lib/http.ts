/**
 * A small fetch wrapper for the Nocturne API.
 *
 * Every failure becomes a {@link ProblemError} built from the API's RFC 9457
 * problem document, so screens can show the server's own explanation.
 */

export interface FieldErrors {
  [field: string]: string;
}

export class ProblemError extends Error {
  readonly status: number;
  readonly slug: string;
  readonly fieldErrors: FieldErrors;
  readonly extras: Record<string, unknown>;

  constructor(
    status: number,
    slug: string,
    detail: string,
    fieldErrors: FieldErrors = {},
    extras: Record<string, unknown> = {},
  ) {
    super(detail);
    this.name = "ProblemError";
    this.status = status;
    this.slug = slug;
    this.fieldErrors = fieldErrors;
    this.extras = extras;
  }
}

export interface TokenSource {
  token(): string | null;
  /** Called when the API rejects a token we sent: the session is over. */
  onExpired(): void;
}

interface ProblemBody {
  type?: string;
  detail?: string;
  errors?: { field: string; message: string }[];
  [key: string]: unknown;
}

const RESERVED = new Set(["type", "title", "status", "detail", "errors", "instance"]);

async function toProblem(response: Response): Promise<ProblemError> {
  let body: ProblemBody = {};
  try {
    body = (await response.json()) as ProblemBody;
  } catch {
    // An HTML error page from a proxy, say. Fall through to a generic message.
  }
  const slug = body.type?.split(":").pop() ?? "http-error";
  const detail = body.detail ?? `The server answered ${response.status} ${response.statusText}.`;
  const fieldErrors: FieldErrors = {};
  for (const { field, message } of body.errors ?? []) fieldErrors[field] ??= message;
  const extras = Object.fromEntries(Object.entries(body).filter(([key]) => !RESERVED.has(key)));
  return new ProblemError(response.status, slug, detail, fieldErrors, extras);
}

export type Http = ReturnType<typeof createHttp>;

/**
 * Where the API lives. Locally Vite proxies /api; a separately hosted web app
 * (Render static site) sets VITE_API_URL=https://<api>.onrender.com/api at build time.
 */
export function apiBase(configured: string | undefined = import.meta.env.VITE_API_URL): string {
  const value = configured?.trim();
  return value ? value.replace(/\/+$/, "") : "/api";
}

export function createHttp(source: TokenSource, base = apiBase()) {
  async function send<T>(method: string, path: string, body?: unknown, query?: URLSearchParams, extra: Record<string, string> = {}) {
    const token = source.token();
    const headers: Record<string, string> = { Accept: "application/json", ...extra };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const search = query && query.size > 0 ? `?${query.toString()}` : "";

    let response: Response;
    try {
      response = await fetch(`${base}${path}${search}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ProblemError(0, "network", "Nocturne can't reach its server. Check your connection and try again.");
    }

    if (!response.ok) {
      const problem = await toProblem(response);
      if (problem.status === 401 && token) source.onExpired();
      throw problem;
    }
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  return {
    get: <T>(path: string, query?: URLSearchParams) => send<T>("GET", path, undefined, query),
    post: <T>(path: string, body?: unknown, headers?: Record<string, string>) => send<T>("POST", path, body, undefined, headers),
    put: <T>(path: string, body: unknown) => send<T>("PUT", path, body),
    patch: <T>(path: string, body?: unknown) => send<T>("PATCH", path, body),
    del: <T = void>(path: string) => send<T>("DELETE", path),
  };
}
