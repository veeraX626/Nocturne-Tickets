import { render } from "@testing-library/react";
import { StrictMode } from "react";
import userEvent from "@testing-library/user-event";

import { App } from "@/app/App";
import { useSession } from "@/features/session/store";
import type { Account } from "@/lib/types";

/** Render the whole app at ``path``, optionally already signed in as ``as``. */
export function renderApp(path = "/", as?: Account) {
  window.history.replaceState(null, "", path);
  if (as) {
    useSession.getState().signIn({
      access_token: `token-${as.id}`,
      token_type: "bearer",
      expires_in: 7200,
      user: as,
    });
  } else {
    useSession.getState().signOut();
  }
  const user = userEvent.setup();
  // StrictMode as in main.tsx: effects run twice, which catches unsafe cleanups.
  return {
    user,
    ...render(
      <StrictMode>
        <App />
      </StrictMode>,
    ),
  };
}
