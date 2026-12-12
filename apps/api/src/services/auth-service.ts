/** Use cases for accounts. Knows nothing about HTTP. */
import type { Clock } from "../domain/clock.js";
import { problems } from "../domain/errors.js";
import type { Notifier } from "../notifications/notifier.js";
import type { Role, User } from "../domain/user.js";
import { DuplicateError, type UnitOfWork } from "../repositories/ports.js";
import type { LoginThrottle } from "../security/login-throttle.js";
import type { PasswordHasher } from "../security/password-hasher.js";
import type { TokenService } from "../security/token-service.js";

export const WRONG_CREDENTIALS = "Email or password is incorrect.";

export interface SignedIn {
  token: string;
  expiresIn: number;
  user: User;
}

export class AuthService {
  private decoyHash: Promise<string> | undefined;

  constructor(
    private readonly uow: UnitOfWork,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly throttle: LoginThrottle,
    private readonly notifier: Notifier,
    private readonly clock: Clock,
  ) {}

  private signIn(user: User): SignedIn {
    const { token, expiresIn } = this.tokens.issue(user.id);
    return { token, expiresIn, user };
  }

  /** New accounts are always customers; admins are made by the seed or by hand. */
  async register(input: { fullName: string; email: string; password: string }): Promise<SignedIn> {
    const email = input.email.toLowerCase();
    if (await this.uow.repos.users.findByEmail(email)) {
      throw problems.conflict("email-taken", `${email} is already registered. Try signing in instead.`);
    }
    try {
      const passwordHash = await this.hasher.hash(input.password);
      const user = await this.uow.transaction(async (repos) => {
        const created = await repos.users.insert({ email, fullName: input.fullName, passwordHash, role: "customer" });
        await this.notifier.welcome(repos, created, this.clock.now());
        return created;
      });
      return this.signIn(user);
    } catch (error) {
      // Two sign-ups for the same address raced; the unique index picked one.
      if (error instanceof DuplicateError) {
        throw problems.conflict("email-taken", `${email} is already registered. Try signing in instead.`);
      }
      throw error;
    }
  }

  async login(input: { email: string; password: string }, client: string): Promise<SignedIn> {
    const email = input.email.toLowerCase();
    // Counted per client *and* account, so one guesser cannot lock everyone out.
    const key = `${client}|${email}`;
    const wait = await this.throttle.retryAfter(key);
    if (wait !== undefined) {
      const minutes = Math.ceil(wait / 60);
      throw problems.tooManyAttempts(
        `Too many sign-in attempts for this account. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`,
        wait,
      );
    }

    const user = await this.uow.repos.users.findByEmail(email);
    // Check a hash even for unknown emails, so response time does not reveal which exist.
    this.decoyHash ??= this.hasher.hash("decoy-password-for-timing");
    const matches = await this.hasher.verify(input.password, user?.passwordHash ?? (await this.decoyHash));
    if (!user || !matches) {
      await this.throttle.recordFailure(key);
      throw problems.unauthenticated(WRONG_CREDENTIALS);
    }
    await this.throttle.reset(key);
    return this.signIn(user);
  }

  /** The account behind a bearer token, read fresh so revocations apply at once. */
  async authenticate(token: string): Promise<User> {
    const id = this.tokens.verify(token);
    const user = await this.uow.repos.users.findById(id);
    if (!user) throw problems.unauthenticated("This account no longer exists.");
    return user;
  }

  /** Create the configured house admin, or bring an existing account in line with config. */
  async ensureAdmin(input: { email: string; password: string; fullName: string }): Promise<User> {
    const email = input.email.toLowerCase();
    const existing = await this.uow.repos.users.findByEmail(email);
    const role: Role = "admin";
    if (!existing) {
      return this.uow.repos.users.insert({
        email,
        fullName: input.fullName,
        passwordHash: await this.hasher.hash(input.password),
        role,
      });
    }
    const samePassword = await this.hasher.verify(input.password, existing.passwordHash);
    await this.uow.repos.users.updateCredentials(existing.id, {
      role,
      ...(samePassword ? {} : { passwordHash: await this.hasher.hash(input.password) }),
    });
    return (await this.uow.repos.users.findById(existing.id))!;
  }
}
