import {
  ArrowUUpLeftIcon,
  BellIcon,
  BellRingingIcon,
  CalendarXIcon,
  ChecksIcon,
  CreditCardIcon,
  HandWavingIcon,
  TicketIcon,
  TimerIcon,
  XCircleIcon,
  type Icon,
} from "@phosphor-icons/react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useLocation } from "wouter";

import { api, NOTIFICATION_PAGE } from "@/lib/api";
import { formatAgo } from "@/lib/dates";
import type { NotificationItem, NotificationKind } from "@/lib/types";

/** How often the badge checks for news while the app is open. */
const POLL_MS = 30_000;

const LOOK: Record<NotificationKind, { icon: Icon; tone: string }> = {
  welcome: { icon: HandWavingIcon, tone: "bg-footlight/15 text-footlight" },
  booking_confirmed: { icon: TicketIcon, tone: "bg-good/15 text-good" },
  hold_expired: { icon: TimerIcon, tone: "bg-cream/10 text-haze" },
  booking_cancelled: { icon: XCircleIcon, tone: "bg-cream/10 text-haze" },
  refund_issued: { icon: ArrowUUpLeftIcon, tone: "bg-footlight/15 text-footlight" },
  event_withdrawn: { icon: CalendarXIcon, tone: "bg-bad/15 text-bad" },
  payment_failed: { icon: CreditCardIcon, tone: "bg-bad/15 text-bad" },
};

function Entry({ note, onOpen }: { note: NotificationItem; onOpen(note: NotificationItem): void }) {
  const { icon: KindIcon, tone } = LOOK[note.kind] ?? LOOK.welcome;
  const unread = note.read_at === null;
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(note)}
        className={clsx(
          "flex w-full cursor-pointer gap-3 rounded-2xl px-3 py-3 text-left transition-colors hover:bg-cream/6 focus-visible:bg-cream/6",
          unread && "bg-cream/[0.03]",
        )}
      >
        <span aria-hidden className={clsx("grid size-10 shrink-0 place-items-center rounded-full", tone)}>
          <KindIcon className="size-5" weight="duotone" />
        </span>
        <span className="min-w-0 flex-1">
          <span className={clsx("block text-sm leading-snug", unread ? "font-semibold text-cream" : "font-medium text-cream/80")}>
            {note.title}
          </span>
          {note.body && <span className="mt-0.5 block text-sm leading-snug text-haze">{note.body}</span>}
          <span className="mt-1 block text-xs text-haze/80">{formatAgo(note.created_at)}</span>
        </span>
        {unread && (
          <span className="mt-1.5 size-2.5 shrink-0 rounded-full bg-footlight shadow-[0_0_12px_var(--color-footlight)]">
            <span className="sr-only">Unread</span>
          </span>
        )}
      </button>
    </li>
  );
}

function Panel({ id, unread, onClose }: { id: string; unread: number; onClose(focusBell: boolean): void }) {
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();

  const list = useInfiniteQuery({
    queryKey: ["notifications", "list"],
    queryFn: ({ pageParam }) => api.notifications(pageParam),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => (last.items.length < NOTIFICATION_PAGE ? undefined : last.items.at(-1)?.id),
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["notifications"] });
  const markAll = useMutation({ mutationFn: api.markAllRead, onSettled: refresh });
  const markOne = useMutation({ mutationFn: (note: NotificationItem) => api.markRead(note.id), onSettled: refresh });

  useEffect(() => panel.current?.focus(), []);

  const open = (note: NotificationItem) => {
    if (note.read_at === null) markOne.mutate(note);
    onClose(false);
    navigate(note.link ?? "/tickets");
  };

  const notes = list.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div
      id={id}
      ref={panel}
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      className="pop-in fixed inset-x-3 top-[4.5rem] z-50 flex max-h-[min(36rem,calc(100dvh-6rem))] flex-col overflow-hidden rounded-3xl border border-seam bg-stalls/95 shadow-2xl ring-1 ring-cream/5 backdrop-blur-xl outline-none sm:absolute sm:inset-x-auto sm:top-14 sm:right-0 sm:w-[25rem]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-seam px-5 py-4">
        <h2 id={titleId} className="display text-2xl">
          Notifications
        </h2>
        <button
          type="button"
          onClick={() => markAll.mutate()}
          disabled={unread === 0 || markAll.isPending}
          className="press inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-footlight hover:bg-footlight/10 disabled:cursor-default disabled:text-haze/60 disabled:hover:bg-transparent"
        >
          <ChecksIcon className="size-4" aria-hidden />
          Mark all as read
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
        {list.isPending ? (
          <div role="status" aria-label="Loading" className="space-y-1 p-1">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex gap-3 px-3 py-3">
                <span className="size-10 shrink-0 animate-pulse rounded-full bg-box" />
                <span className="flex-1 space-y-2 pt-1">
                  <span className="block h-3.5 w-3/4 animate-pulse rounded-full bg-box" />
                  <span className="block h-3 w-1/2 animate-pulse rounded-full bg-box/70" />
                </span>
              </div>
            ))}
          </div>
        ) : list.isError ? (
          <p role="alert" className="px-4 py-8 text-center text-sm text-bad">
            {list.error.message}
          </p>
        ) : notes.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-12 text-center">
            <span aria-hidden className="grid size-14 place-items-center rounded-full bg-footlight/10 text-footlight">
              <BellIcon className="size-7" weight="duotone" />
            </span>
            <p className="display mt-4 text-2xl">You're all caught up.</p>
            <p className="mt-1 text-sm text-haze">Confirmations, refunds and changes to your bookings will appear here.</p>
          </div>
        ) : (
          <>
            <ul className="space-y-1">
              {notes.map((note) => (
                <Entry key={note.id} note={note} onOpen={open} />
              ))}
            </ul>
            {list.hasNextPage && (
              <div className="p-2">
                <button
                  type="button"
                  onClick={() => void list.fetchNextPage()}
                  disabled={list.isFetchingNextPage}
                  className="press w-full cursor-pointer rounded-full border border-seam py-2.5 text-sm font-medium text-cream/85 hover:border-cream/40 hover:text-cream"
                >
                  Show earlier
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/**
 * The bell in the top bar: a badge with the unread count (checked every
 * 30 seconds, and straight after anything you do), and a panel with the
 * notifications themselves.
 */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const bell = useRef<HTMLButtonElement>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const count = useQuery({ queryKey: ["notifications", "count"], queryFn: api.unreadCount, refetchInterval: POLL_MS });
  const unread = count.data?.unread ?? 0;

  const close = useCallback((focusBell: boolean) => {
    setOpen(false);
    if (focusBell) bell.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close(true);
    };
    const onPointer = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) close(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open, close]);

  const Glyph = unread > 0 ? BellRingingIcon : BellIcon;

  return (
    <div ref={wrapper} className="relative">
      <button
        ref={bell}
        type="button"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => (open ? close(false) : setOpen(true))}
        className={clsx(
          "press relative grid size-11 cursor-pointer place-items-center rounded-full border text-cream/85 hover:border-cream/50 hover:text-cream",
          open ? "border-cream/50 bg-cream/8 text-cream" : "border-cream/15",
        )}
      >
        <Glyph className="size-5" weight={unread > 0 ? "fill" : "regular"} aria-hidden />
        {unread > 0 && (
          <span
            aria-hidden
            className="tabular absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-footlight px-1 text-[11px] font-bold text-on-footlight ring-2 ring-velvet"
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && <Panel id={panelId} unread={unread} onClose={close} />}
    </div>
  );
}
