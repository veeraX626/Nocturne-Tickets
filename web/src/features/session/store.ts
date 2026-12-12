import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { Account, SessionPayload } from "@/lib/types";

interface SessionState {
  token: string | null;
  user: Account | null;
  expiresAt: number | null;
  signIn(payload: SessionPayload): void;
  signOut(): void;
  /** The token, unless it has run out. */
  liveToken(): string | null;
}

/** Who is signed in. Kept in localStorage so a reload keeps you signed in. */
export const useSession = create<SessionState>()(
  persist(
    (set, get) => ({
      token: null,
      user: null,
      expiresAt: null,
      signIn: (payload) =>
        set({
          token: payload.access_token,
          user: payload.user,
          expiresAt: Date.now() + payload.expires_in * 1000,
        }),
      signOut: () => set({ token: null, user: null, expiresAt: null }),
      liveToken: () => {
        const { token, expiresAt } = get();
        return token && expiresAt && expiresAt > Date.now() ? token : null;
      },
    }),
    { name: "nocturne.session", partialize: ({ token, user, expiresAt }) => ({ token, user, expiresAt }) },
  ),
);

/** The signed-in account, or null. Re-renders when the session changes. */
export function useAccount(): Account | null {
  const user = useSession((s) => s.user);
  const token = useSession((s) => s.token);
  return token ? user : null;
}
