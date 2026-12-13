import type { RequestHandler, Response } from "express";

import { problems } from "../../domain/errors.js";
import { isAdmin, type User } from "../../domain/user.js";
import type { AuthService } from "../../services/auth-service.js";

/** Require a valid bearer token; the account is put on res.locals.user. */
export function authenticate(auth: AuthService): RequestHandler {
  return async (request, response, next) => {
    const header = request.get("authorization") ?? "";
    const [scheme, token] = header.split(" ");
    if (!token || scheme?.toLowerCase() !== "bearer") {
      throw problems.unauthenticated("Sign in to continue: this needs a bearer token.");
    }
    response.locals.user = await auth.authenticate(token.trim());
    next();
  };
}

/**
 * For public routes: a valid bearer token puts the account on
 * res.locals.user; no token, or one that no longer works, browses as a guest.
 */
export function identify(auth: AuthService): RequestHandler {
  return async (request, response, next) => {
    const [scheme, token] = (request.get("authorization") ?? "").split(" ");
    if (token && scheme?.toLowerCase() === "bearer") {
      try {
        response.locals.user = await auth.authenticate(token.trim());
      } catch {
        // Treated as signed out: the catalogue is public.
      }
    }
    next();
  };
}

/** The signed-in account, or undefined for a guest on a public route. */
export function maybeUser(response: Response): User | undefined {
  return response.locals.user as User | undefined;
}

/** Allow only the given role through. Must come after authenticate(). */
export function authorize(role: "admin"): RequestHandler {
  return (_request, response, next) => {
    if (role === "admin" && !isAdmin(currentUser(response))) {
      throw problems.forbidden("Only the box-office team (admins) can do that.");
    }
    next();
  };
}

/** The signed-in account for this request. */
export function currentUser(response: Response): User {
  const user = response.locals.user as User | undefined;
  if (!user) throw problems.unauthenticated("Sign in to continue: this needs a bearer token.");
  return user;
}
