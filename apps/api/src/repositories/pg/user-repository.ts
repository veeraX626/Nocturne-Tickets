import type { Queryable } from "../../db/pool.js";
import type { NewUser, Role, User } from "../../domain/user.js";
import type { UserRepository } from "../ports.js";
import { rethrowDuplicate } from "./errors.js";

interface UserRow {
  id: number;
  email: string;
  full_name: string;
  password_hash: string;
  role: Role;
  created_at: Date;
}

const toUser = (row: UserRow): User => ({
  id: row.id,
  email: row.email,
  fullName: row.full_name,
  passwordHash: row.password_hash,
  role: row.role,
  createdAt: row.created_at,
});

export class PgUserRepository implements UserRepository {
  constructor(private readonly db: Queryable) {}

  async findById(id: number): Promise<User | undefined> {
    const { rows } = await this.db.query<UserRow>("SELECT * FROM users WHERE id = $1", [id]);
    return rows[0] && toUser(rows[0]);
  }

  async findByEmail(email: string): Promise<User | undefined> {
    const { rows } = await this.db.query<UserRow>("SELECT * FROM users WHERE email = $1", [email.toLowerCase()]);
    return rows[0] && toUser(rows[0]);
  }

  async insert(user: NewUser): Promise<User> {
    try {
      const { rows } = await this.db.query<UserRow>(
        `INSERT INTO users (email, full_name, password_hash, role)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [user.email.toLowerCase(), user.fullName, user.passwordHash, user.role],
      );
      return toUser(rows[0]!);
    } catch (error) {
      rethrowDuplicate(error);
    }
  }

  async updateCredentials(
    id: number,
    changes: { passwordHash?: string; role?: Role; fullName?: string },
  ): Promise<void> {
    await this.db.query(
      `UPDATE users SET
         password_hash = COALESCE($2, password_hash),
         role          = COALESCE($3, role),
         full_name     = COALESCE($4, full_name)
       WHERE id = $1`,
      [id, changes.passwordHash ?? null, changes.role ?? null, changes.fullName ?? null],
    );
  }
}
