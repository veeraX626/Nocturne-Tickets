export type Role = "customer" | "admin";

export interface User {
  id: number;
  email: string;
  fullName: string;
  passwordHash: string;
  role: Role;
  createdAt: Date;
}

export interface NewUser {
  email: string;
  fullName: string;
  passwordHash: string;
  role: Role;
}

export const isAdmin = (user: Pick<User, "role">): boolean => user.role === "admin";
