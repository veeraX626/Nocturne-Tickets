import { Router } from "express";

import type { AuthService } from "../../services/auth-service.js";
import { credentialsSchema, registrationSchema } from "../../validators/auth.js";
import { validate } from "../../validators/common.js";
import { authenticate, currentUser } from "../middleware/authenticate.js";
import { presentSession, presentUser } from "../presenters.js";

/** POST /register, POST /login, GET /me */
export function authRoutes(auth: AuthService): Router {
  const router = Router();

  router.post("/register", async (request, response) => {
    const body = validate(registrationSchema, request.body);
    const session = await auth.register({ fullName: body.full_name, email: body.email, password: body.password });
    response.status(201).json(presentSession(session));
  });

  router.post("/login", async (request, response) => {
    const body = validate(credentialsSchema, request.body);
    const session = await auth.login(body, request.ip ?? "unknown");
    response.json(presentSession(session));
  });

  router.get("/me", authenticate(auth), (_request, response) => {
    response.json(presentUser(currentUser(response)));
  });

  return router;
}
