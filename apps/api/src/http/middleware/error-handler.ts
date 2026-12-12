import { STATUS_CODES } from "node:http";

import type { ErrorRequestHandler, RequestHandler, Response } from "express";

import { Problem } from "../../domain/errors.js";

const MEDIA_TYPE = "application/problem+json";

/** Write a problem document. */
export function sendProblem(response: Response, problem: Problem): void {
  for (const [name, value] of Object.entries(problem.headers)) response.setHeader(name, value);
  response
    .status(problem.status)
    .type(MEDIA_TYPE)
    .send(
      JSON.stringify({
        type: `urn:nocturne:problem:${problem.slug}`,
        title: STATUS_CODES[problem.status] ?? "Error",
        status: problem.status,
        detail: problem.detail,
        ...problem.extensions,
      }),
    );
}

/** Anything no route claimed. */
export const notFoundHandler: RequestHandler = (request, response) => {
  sendProblem(response, new Problem(404, "not-found", `Nothing lives at ${request.method} ${request.path}.`));
};

interface BodyParserError extends Error {
  type?: string;
  status?: number;
}

/**
 * The last middleware: domain problems become problem+json, body-parser
 * failures become 400/413, and anything unexpected is logged and hidden
 * behind a generic 500 so internals never leak to the client.
 */
export const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, next) => {
  if (response.headersSent) return next(error);
  if (error instanceof Problem) return sendProblem(response, error);

  const parserError = error as BodyParserError;
  if (parserError?.type === "entity.parse.failed") {
    return sendProblem(response, new Problem(400, "malformed-json", "The request body is not valid JSON."));
  }
  if (parserError?.type === "entity.too.large") {
    return sendProblem(response, new Problem(413, "payload-too-large", "The request body is too large."));
  }
  if (parserError?.status === 415 || parserError?.type === "encoding.unsupported") {
    return sendProblem(response, new Problem(415, "unsupported-media-type", parserError.message));
  }

  console.error("[api] unexpected error:", error);
  sendProblem(response, new Problem(500, "internal-error", "Something went wrong on our side. Please try again."));
};
