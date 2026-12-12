import request from "supertest";
import type { Express } from "express";
import type pg from "pg";

let serial = 0;
export const uniqueEmail = (who = "guest") => `${who}-${Date.now()}-${++serial}@example.com`;

export interface Session {
  token: string;
  auth: { Authorization: string };
  user: { id: number; email: string; full_name: string; is_admin: boolean };
}

/** Register a guest through the API. */
export async function registerGuest(app: Express, name = "Mira Kapoor", password = "opening-night"): Promise<Session> {
  const response = await request(app)
    .post("/api/auth/register")
    .send({ full_name: name, email: uniqueEmail(), password });
  if (response.status !== 201) throw new Error(`register failed: ${response.status} ${JSON.stringify(response.body)}`);
  return {
    token: response.body.access_token,
    auth: { Authorization: `Bearer ${response.body.access_token}` },
    user: response.body.user,
  };
}

/** Register someone, promote them to admin in the database, and sign in again. */
export async function signInAdmin(app: Express, pool: pg.Pool): Promise<Session> {
  const guest = await registerGuest(app, "House Manager", "Backstage#2026");
  await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [guest.user.id]);
  const response = await request(app)
    .post("/api/auth/login")
    .send({ email: guest.user.email, password: "Backstage#2026" });
  return {
    token: response.body.access_token,
    auth: { Authorization: `Bearer ${response.body.access_token}` },
    user: response.body.user,
  };
}
