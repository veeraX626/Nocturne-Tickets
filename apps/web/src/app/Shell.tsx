import { CalendarDotsIcon, SignInIcon, SignOutIcon, StorefrontIcon, TicketIcon, type Icon } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import type { ReactNode } from "react";
import { Link, useLocation } from "wouter";

import { NotificationBell } from "@/features/notifications/NotificationBell";
import { useSession } from "@/features/session/store";
import type { Account } from "@/lib/types";
import { Wordmark } from "@/ui/Mark";

interface Stop {
  href: string;
  label: string;
  icon: Icon;
}

function stopsFor(account: Account | null): Stop[] {
  const stops: Stop[] = [{ href: "/", label: "What's on", icon: CalendarDotsIcon }];
  if (!account) return stops;
  stops.push({ href: "/tickets", label: "My tickets", icon: TicketIcon });
  if (account.is_admin) stops.push({ href: "/box-office", label: "Box office", icon: StorefrontIcon });
  return stops;
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

/**
 * The app frame: a glass bar across the top that the featured photograph runs
 * under, the pages as one segmented control, and a tab bar on phones.
 */
export function Shell({ account, children }: { account: Account | null; children: ReactNode }) {
  const [location] = useLocation();
  const signOut = useSession((s) => s.signOut);
  const queryClient = useQueryClient();
  const stops = stopsFor(account);

  const leave = () => {
    signOut();
    queryClient.clear();
  };

  return (
    <div className="house min-h-dvh">
      <a href="#main" className="sr-only z-50 rounded-full bg-footlight px-4 py-2 font-semibold text-on-footlight focus:not-sr-only focus:fixed focus:top-3 focus:left-4">
        Skip to content
      </a>

      <header className="fixed inset-x-0 top-0 z-40">
        {/* The glass is its own layer: a backdrop filter on the header itself would
            become the containing block of the fixed tab bar below and pin it up here. */}
        <div aria-hidden className="absolute inset-0 -z-10 border-b border-cream/8 bg-velvet/55 backdrop-blur-xl backdrop-saturate-150" />
        <div className="page flex h-16 items-center gap-4">
          <Link href="/" className="mr-auto rounded-lg" aria-label="Nocturne, what's on">
            <Wordmark />
          </Link>

          <nav
            aria-label="Main"
            className="fixed inset-x-0 bottom-0 z-40 border-t border-cream/10 bg-velvet/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:static md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none"
          >
            <ul className="grid auto-cols-fr grid-flow-col md:flex md:gap-1 md:rounded-full md:border md:border-cream/10 md:bg-stalls/70 md:p-1">
              {stops.map((stop) => {
                const here = stop.href === "/" ? location === "/" : location.startsWith(stop.href);
                const StopIcon = stop.icon;
                return (
                  <li key={stop.href}>
                    <Link
                      href={stop.href}
                      aria-current={here ? "page" : undefined}
                      className={clsx(
                        "flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors md:min-h-10 md:flex-row md:gap-2 md:rounded-full md:px-4 md:text-sm",
                        here ? "text-footlight md:bg-cream md:text-velvet" : "text-cream/70 hover:text-cream",
                      )}
                    >
                      <StopIcon className="size-6 md:size-[18px]" weight={here ? "fill" : "regular"} aria-hidden />
                      {stop.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          {!account ? (
            <div className="flex items-center gap-2 md:ml-auto">
              <Link href="/sign-in" className="press flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold text-cream/90 ring-1 ring-cream/15 hover:ring-cream/50">
                <SignInIcon className="size-5" aria-hidden />
                Sign in
              </Link>
              <Link href="/join" className="press hidden min-h-11 items-center rounded-full bg-footlight px-4 text-sm font-semibold text-on-footlight sm:flex">
                Join free
              </Link>
            </div>
          ) : (
          <div className="flex items-center gap-3 md:ml-auto">
            <span className="hidden items-center gap-2.5 lg:flex" title={account.email}>
              <span aria-hidden className="grid size-9 place-items-center rounded-full bg-box text-sm font-semibold ring-1 ring-seam">
                {initials(account.full_name)}
              </span>
              <span className="leading-tight">
                <span className="block text-sm font-medium">{account.full_name}</span>
                <span className="block text-xs text-haze">{account.is_admin ? "Box-office team" : "Guest"}</span>
              </span>
            </span>
            <NotificationBell />
            <button
              type="button"
              onClick={leave}
              className="press grid size-11 cursor-pointer place-items-center rounded-full border border-cream/15 text-cream/85 hover:border-cream/50 hover:text-cream"
            >
              <SignOutIcon className="size-5" aria-hidden />
              <span className="sr-only">Sign out</span>
            </button>
          </div>
          )}
        </div>
      </header>

      <main id="main" className="min-w-0 pb-28 md:pb-16">
        {children}
      </main>
    </div>
  );
}
