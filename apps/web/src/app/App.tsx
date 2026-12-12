import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
  return new QueryClient({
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
}

function SignedIn({ children, adminOnly = false }: { children: ReactNode; adminOnly?: boolean }) {
  const account = useAccount();
  if (!account) return <Redirect to="/sign-in" replace />;
  if (adminOnly && !account.is_admin) return <Redirect to="/" replace />;
  return <Shell account={account}>{children}</Shell>;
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
          <SignedIn>
            <ProgrammePage />
          </SignedIn>
        </Route>
        <Route>
          <Redirect to="/" replace />
        </Route>
      </Switch>
      <Toaster position="bottom-center" theme="dark" offset={96} toastOptions={{ className: "font-sans" }} />
    </QueryClientProvider>
  );
}
