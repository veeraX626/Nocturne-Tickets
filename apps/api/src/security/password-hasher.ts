/**
 * Password hashing with bcrypt.
 *
 * bcrypt only reads the first 72 bytes of its input, so the password is
 * first condensed with SHA-256 (base64, 44 bytes): every character counts.
 */
import { createHash } from "node:crypto";

import bcrypt from "bcryptjs";

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
}

const condense = (password: string) => createHash("sha256").update(password, "utf8").digest("base64");

export class BcryptPasswordHasher implements PasswordHasher {
  constructor(private readonly rounds: number) {}

  hash(password: string): Promise<string> {
    return bcrypt.hash(condense(password), this.rounds);
  }

  verify(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(condense(password), hash);
  }
}
