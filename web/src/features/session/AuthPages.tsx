import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "wouter";

import { api } from "@/lib/api";
import { ProblemError } from "@/lib/http";
import { LINES } from "@/lib/categories";
import { HOUSE_PHOTO } from "@/lib/covers";
import { CATEGORIES } from "@/lib/types";
import { Button } from "@/ui/Button";
import { TextField } from "@/ui/Field";
import { Wordmark } from "@/ui/Mark";

import { useSession } from "./store";

/** Split screen: the house in full swing on one side, the form on the other. */
function AuthFrame({ title, intro, children }: { title: string; intro: ReactNode; children: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-velvet lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <section className="relative isolate flex min-h-72 flex-col justify-between overflow-hidden px-6 py-6 sm:px-10 lg:px-14 lg:py-10">
        <div className="absolute inset-0 -z-10">
          <img src={HOUSE_PHOTO.src} srcSet={HOUSE_PHOTO.srcSet} sizes="(min-width: 1024px) 56vw, 100vw" alt="" className="lights-down size-full object-cover" />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-velvet via-velvet/40 to-velvet/50" />
          <div aria-hidden className="absolute inset-0 hidden bg-gradient-to-r from-transparent via-transparent to-velvet lg:block" />
        </div>
        <Wordmark />
        <div className="rise mt-24">
          <p className="display max-w-[13ch] text-5xl leading-[0.98] sm:text-7xl">Good seats go first.</p>
          <p className="mt-4 max-w-[42ch] text-cream/85">
            Concerts, talks, matches, plays, workshops and festivals across the city, booked in a minute and cancellable until the doors open.
          </p>
          <ul className="mt-6 flex flex-wrap gap-2" aria-label="What you can book">
            {CATEGORIES.map((c) => (
              <li key={c} className="flex items-center gap-2 rounded-full bg-velvet/60 px-3 py-1 text-sm ring-1 ring-cream/10 backdrop-blur">
                <span aria-hidden className="size-2 rounded-full" style={{ background: LINES[c].colour }} />
                {LINES[c].label}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="flex items-center px-6 py-12 sm:px-10 lg:px-16">
        <div className="pop-in w-full max-w-md">
          <h1 className="display text-5xl">{title}</h1>
          <div className="mt-3 text-haze">{intro}</div>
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
          <Link href="/join" className="font-semibold text-footlight underline decoration-footlight/40 underline-offset-4 hover:decoration-footlight">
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
          <p role="alert" className="rounded-2xl border border-bad/40 bg-bad/10 px-4 py-3 text-sm font-medium text-bad">
            {attempt.error.message}
          </p>
        )}
        <Button type="submit" busy={attempt.isPending} className="min-h-13 w-full text-lg">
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
          <Link href="/sign-in" className="font-semibold text-footlight underline decoration-footlight/40 underline-offset-4 hover:decoration-footlight">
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
          <p role="alert" className="rounded-2xl border border-bad/40 bg-bad/10 px-4 py-3 text-sm font-medium text-bad">
            {general}
          </p>
        )}
        <Button type="submit" busy={attempt.isPending} className="min-h-13 w-full text-lg">
          Create account
        </Button>
      </form>
    </AuthFrame>
  );
}
