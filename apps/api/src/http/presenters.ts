/**
 * Domain objects as they appear on the wire: snake_case JSON, rupees as
 * numbers, instants as ISO-8601 strings. The only place that shape is decided.
 */
import { isAdmin, type User } from "../domain/user.js";
import type { SignedIn } from "../services/auth-service.js";

export const presentUser = (user: User) => ({
  id: user.id,
  full_name: user.fullName,
  email: user.email,
  is_admin: isAdmin(user),
});

export const presentSession = (session: SignedIn) => ({
  access_token: session.token,
  token_type: "bearer" as const,
  expires_in: session.expiresIn,
  user: presentUser(session.user),
});
