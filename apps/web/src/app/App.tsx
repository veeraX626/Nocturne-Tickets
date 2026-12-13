import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Toaster } from "sonner";
import { Redirect, Route, Switch } from "wouter";

import { BoxOfficePage } from "@/features/boxoffice/BoxOfficePage";
import { ProgrammePage } from "@/features/programme/ProgrammePage";
import { JoinPage, SignInPage } from "@/features/session/AuthPages";
import { useAccount } from "@/features/session/store";
import { MyTicketsPage } from "@/features/tickets/MyTicketsPage";
import { ProblemError } from "@/lib/http";

import { Shell } from "./Shell";

function makeQueryClient() {
  const client: QueryClient = new QueryClient({
    // Anything you do (book, pay, cancel...) may have produced news: check at once
    // instead of waiting for the bell's next poll.
    mutationCache: new MutationCache({
      onSettled: () => void client.invalidateQueries({ queryKey: ["notifications"] }),
    }),
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        refetchOnWindowFocus: true,
        // Retry only what a retry can fix: the network or a server hiccup, never a 4xx.
        retry: (count, error) =>
          count < 2 && error instanceof ProblemError && (error.status === 0 || error.status >= 500),
      },
    },
  });
  return client;
}

function SignedIn({ children, adminOnly = false }: { children: ReactNode; adminOnly?: boolean }) {
  const account = useAccount();
  if (!account) return <Redirect to="/sign-in" replace />;
  if (adminOnly && !account.is_admin) return <Redirect to="/" replace />;
  return <Shell account={account}>{children}</Shell>;
}

/** Open to everyone: guests browse in the same frame, with Sign in where the account menu would be. */
function Browse({ children }: { children: ReactNode }) {
  return <Shell account={useAccount()}>{children}</Shell>;
}

function SignedOut({ children }: { children: ReactNode }) {
  return useAccount() ? <Redirect to="/" replace /> : <>{children}</>;
}

export function App() {
  const [queryClient] = useState(makeQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <Switch>
        <Route path="/sign-in">
          <SignedOut>
            <SignInPage />
          </SignedOut>
        </Route>
        <Route path="/join">
          <SignedOut>
            <JoinPage />
          </SignedOut>
        </Route>
        <Route path="/tickets">
          <SignedIn>
            <MyTicketsPage />
          </SignedIn>
        </Route>
        <Route path="/box-office">
          <SignedIn adminOnly>
            <BoxOfficePage />
          </SignedIn>
        </Route>
        <Route path="/">
          <Browse>
            <ProgrammePage />
          </Browse>
        </Route>
        <Route>
          <Redirect to="/" replace />
        </Route>
      </Switch>
      <Toaster position="bottom-center" theme="dark" offset={96} toastOptions={{ className: "font-sans" }} />
    </QueryClientProvider>
  );
}
