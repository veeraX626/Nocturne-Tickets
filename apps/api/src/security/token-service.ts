/**
 * Signed access tokens: HS256 JWTs that carry only the user id and expiry.
 * Times come from the injected Clock, so expiry is testable.
 */
import jwt from "jsonwebtoken";

import type { Clock } from "../domain/clock.js";
import { problems } from "../domain/errors.js";

export interface IssuedToken {
  token: string;
  expiresIn: number;
}

export interface TokenService {
  issue(userId: number): IssuedToken;
  /** The user id inside a valid token; throws a 401 problem otherwise. */
  verify(token: string): number;
}

export class JwtTokenService implements TokenService {
  constructor(
    private readonly secret: string,
    private readonly ttlSeconds: number,
    private readonly clock: Clock,
  ) {}

  private nowSeconds(): number {
    return Math.floor(this.clock.now().getTime() / 1000);
  }

  issue(userId: number): IssuedToken {
    const iat = this.nowSeconds();
    const token = jwt.sign({ sub: String(userId), iat, exp: iat + this.ttlSeconds }, this.secret, {
      algorithm: "HS256",
    });
    return { token, expiresIn: this.ttlSeconds };
  }

  verify(token: string): number {
    let claims: jwt.JwtPayload;
    try {
      claims = jwt.verify(token, this.secret, {
        algorithms: ["HS256"],
        clockTimestamp: this.nowSeconds(),
      }) as jwt.JwtPayload;
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw problems.unauthenticated("Your session has expired. Please sign in again.");
      }
      throw problems.unauthenticated("The access token is not valid.");
    }
    const id = Number(claims.sub);
    if (!Number.isSafeInteger(id) || id <= 0 || typeof claims.exp !== "number") {
      throw problems.unauthenticated("The access token is not valid.");
    }
    return id;
  }
}
