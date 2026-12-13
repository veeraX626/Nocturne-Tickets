import { describe, expect, it } from "vitest";

import { FixedClock } from "../../src/domain/clock.js";
import { BcryptPasswordHasher } from "../../src/security/password-hasher.js";
import { JwtTokenService } from "../../src/security/token-service.js";

describe("BcryptPasswordHasher", () => {
  const hasher = new BcryptPasswordHasher(4);

  it("hashes with bcrypt and verifies the original password only", async () => {
    const hash = await hasher.hash("opening-night");
    expect(hash).toMatch(/^\$2[aby]\$04\$/);
    expect(hash).not.toContain("opening-night");
    expect(await hasher.verify("opening-night", hash)).toBe(true);
    expect(await hasher.verify("Opening-night", hash)).toBe(false);
  });

  it("lets every character of a long passphrase count (bcrypt alone stops at 72 bytes)", async () => {
    const stem = "x".repeat(80);
    const hash = await hasher.hash(`${stem}-one`);
    expect(await hasher.verify(`${stem}-two`, hash)).toBe(false);
  });
});

describe("JwtTokenService", () => {
  const clock = new FixedClock("2027-01-01T10:00:00Z");
  const tokens = new JwtTokenService("unit-test-signing-key-0123456789", 3600, clock);

  it("issues a token that names the user and says how long it lasts", () => {
    const issued = tokens.issue(42);
    expect(issued.expiresIn).toBe(3600);
    expect(tokens.verify(issued.token)).toBe(42);
  });

  it("refuses an expired token", () => {
    const issued = tokens.issue(7);
    clock.advance(3601 * 1000);
    expect(() => tokens.verify(issued.token)).toThrow(/expired/);
    clock.set("2027-01-01T10:00:00Z");
  });

  it("refuses a token signed with another key or tampered with", () => {
    const other = new JwtTokenService("some-other-signing-key-9876543210", 3600, clock);
    expect(() => tokens.verify(other.issue(1).token)).toThrow(/not valid/);
    const [head, , signature] = tokens.issue(1).token.split(".");
    const forged = Buffer.from(JSON.stringify({ sub: "999", exp: 9_999_999_999 })).toString("base64url");
    expect(() => tokens.verify(`${head}.${forged}.${signature}`)).toThrow(/not valid/);
  });

  it("refuses the 'none' algorithm", () => {
    const head = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const body = Buffer.from(JSON.stringify({ sub: "1", exp: 9_999_999_999 })).toString("base64url");
    expect(() => tokens.verify(`${head}.${body}.`)).toThrow(/not valid/);
  });
});
