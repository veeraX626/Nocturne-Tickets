import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "wouter";

import { api } from "@/lib/api";
import { ProblemError } from "@/lib/http";
import { LINES } from "@/lib/categories";
import { CATEGORIES } from "@/lib/types";
import { Button } from "@/ui/Button";
import { TextField } from "@/ui/Field";
import { LineMark } from "@/ui/LineMark";
import { NightMap } from "@/ui/NightMap";

import { useSession } from "./store";

/** Split screen: the night map on the plum panel, the form on paper. */
function AuthFrame({ title, intro, children }: { title: string; intro: ReactNode; children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <section className="relative flex flex-col justify-between overflow-hidden bg-night px-6 py-8 text-moon sm:px-10 lg:px-14 lg:py-12">
        <div className="flex items-center gap-3">
          <LineMark className="size-10" />
          <span className="wide text-2xl font-bold">Nocturne</span>
        </div>
        <NightMap className="mx-auto my-6 hidden w-full max-w-md lg:block" />
        <div>
          <p className="wide max-w-[18ch] text-3xl font-bold leading-[1.05] sm:text-5xl">
            Every night out in town, on one map.
          </p>
          <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-moon/80" aria-label="What you can book">
            {CATEGORIES.map((c) => (
              <li key={c} className="flex items-center gap-2">
                <span aria-hidden className="h-1.5 w-5 rounded-full" style={{ background: LINES[c].line }} />
                {LINES[c].label}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="flex items-center px-6 py-12 sm:px-10 lg:px-16">
        <div className="w-full max-w-md">
          <h1 className="wide text-4xl font-bold">{title}</h1>
          <div className="mt-3 text-ink-soft">{intro}</div>
          {children}
        </div>
      </section>
    </div>
  );
}

function useSessionForm<T>(request: (input: T) => Promise<Parameters<ReturnType<typeof useSession.getState>["signIn"]>[0]>) {
  const signIn = useSession((s) => s.signIn);
  return useMutation({ mutationFn: request, onSuccess: signIn });
}

export function SignInPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const attempt = useSessionForm(() => api.signIn(email, password));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    attempt.mutate(undefined);
  };

  return (
    <AuthFrame
      title="Sign in"
      intro={
        <>
          New here?{" "}
          <Link href="/join" className="font-semibold text-ink underline decoration-2 underline-offset-4">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="mt-8 space-y-5" noValidate>
        <TextField label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {attempt.error && (
          <p role="alert" className="rounded-xl bg-bad/10 px-4 py-3 text-sm font-medium text-bad">
            {attempt.error.message}
          </p>
        )}
        <Button type="submit" busy={attempt.isPending} className="w-full">
          Sign in
        </Button>
      </form>
    </AuthFrame>
  );
}

export function JoinPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const attempt = useSessionForm(() => api.join(name, email, password));

  const fieldErrors = attempt.error instanceof ProblemError ? attempt.error.fieldErrors : {};
  const general = attempt.error && Object.keys(fieldErrors).length === 0 ? attempt.error.message : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    attempt.mutate(undefined);
  };

  return (
    <AuthFrame
      title="Create an account"
      intro={
        <>
          Already booked with us?{" "}
          <Link href="/sign-in" className="font-semibold text-ink underline decoration-2 underline-offset-4">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="mt-8 space-y-5" noValidate>
        <TextField label="Your name" autoComplete="name" required value={name} error={fieldErrors.full_name} onChange={(e) => setName(e.target.value)} />
        <TextField label="Email" type="email" autoComplete="email" required value={email} error={fieldErrors.email} onChange={(e) => setEmail(e.target.value)} />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          required
          value={password}
          error={fieldErrors.password}
          hint="At least 8 characters."
          onChange={(e) => setPassword(e.target.value)}
        />
        {general && (
          <p role="alert" className="rounded-xl bg-bad/10 px-4 py-3 text-sm font-medium text-bad">
            {general}
          </p>
        )}
        <Button type="submit" busy={attempt.isPending} className="w-full">
          Create account
        </Button>
      </form>
    </AuthFrame>
  );
}
