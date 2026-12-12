import { CalendarDotsIcon, SignOutIcon, StorefrontIcon, TicketIcon, type Icon } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import type { ReactNode } from "react";
import { Link, useLocation } from "wouter";

import { useSession } from "@/features/session/store";
import type { Account } from "@/lib/types";
import { LineMark } from "@/ui/LineMark";

interface Stop {
  href: string;
  label: string;
  icon: Icon;
}

function stopsFor(account: Account): Stop[] {
  const stops: Stop[] = [
    { href: "/", label: "What's on", icon: CalendarDotsIcon },
    { href: "/tickets", label: "My tickets", icon: TicketIcon },
  ];
  if (account.is_admin) stops.push({ href: "/box-office", label: "Box office", icon: StorefrontIcon });
  return stops;
}

/**
 * The app frame. On wide screens the navigation is a line on the night panel
 * with each page as a station; on phones it becomes a bottom tab bar.
 */
export function Shell({ account, children }: { account: Account; children: ReactNode }) {
  const [location] = useLocation();
  const signOut = useSession((s) => s.signOut);
  const queryClient = useQueryClient();
  const stops = stopsFor(account);

  const leave = () => {
    signOut();
    queryClient.clear();
  };

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[17rem_1fr]">
      <a href="#main" className="sr-only z-50 rounded-full bg-moon px-4 py-2 text-night focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        Skip to content
      </a>

      <aside className="flex items-center bg-night text-moon lg:sticky lg:top-0 lg:h-dvh lg:flex-col lg:items-stretch">
        <div className="flex-1 px-5 py-4 lg:flex-none lg:px-7 lg:pt-8 lg:pb-10">
          <Link href="/" className="flex items-center gap-3 rounded-lg">
            <LineMark />
            <span className="wide text-xl font-bold tracking-tight">Nocturne</span>
          </Link>
        </div>

        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-night-line bg-night lg:static lg:flex-1 lg:border-0 lg:px-7"
        >
          <ol className="relative grid auto-cols-fr grid-flow-col lg:block">
            {/* The line the stations sit on (desktop only). */}
            <span aria-hidden className="absolute top-4 bottom-4 left-[0.6875rem] hidden w-1 rounded-full bg-night-line lg:block" />
            {stops.map((stop) => {
              const here = stop.href === "/" ? location === "/" : location.startsWith(stop.href);
              const StopIcon = stop.icon;
              return (
                <li key={stop.href} className="relative lg:py-2">
                  <Link
                    href={stop.href}
                    aria-current={here ? "page" : undefined}
                    className={clsx(
                      "flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium lg:min-h-11 lg:flex-row lg:justify-start lg:gap-4 lg:text-base",
                      here ? "text-moon" : "text-moon/65 hover:text-moon",
                    )}
                  >
                    <span
                      aria-hidden
                      className={clsx(
                        "relative hidden size-[1.625rem] shrink-0 rounded-full border-4 transition-colors lg:block",
                        here ? "border-moon bg-moon" : "border-night-line bg-night",
                      )}
                    >
                      {here && <span className="absolute inset-1 rounded-full bg-night" />}
                    </span>
                    <StopIcon className="size-6 lg:hidden" weight={here ? "fill" : "regular"} aria-hidden />
                    <span className={clsx(here && "lg:semi-wide lg:font-semibold")}>{stop.label}</span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </nav>

        {/* One sign-out control: top right on phones, foot of the panel on desktop. */}
        <div className="px-4 lg:border-t lg:border-night-line lg:px-7 lg:py-6">
          <div className="hidden lg:block">
            <p className="font-semibold">{account.full_name}</p>
            <p className="truncate text-sm text-moon/65">{account.is_admin ? "Box-office team" : account.email}</p>
          </div>
          <button
            type="button"
            onClick={leave}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-2 border-night-line px-4 text-sm font-medium hover:border-moon lg:mt-4"
          >
            <SignOutIcon className="size-5" aria-hidden />
            Sign out
          </button>
        </div>
      </aside>

      <main id="main" className="min-w-0 px-5 pt-8 pb-28 sm:px-8 lg:px-14 lg:pt-14 lg:pb-16">
        {children}
      </main>
    </div>
  );
}
