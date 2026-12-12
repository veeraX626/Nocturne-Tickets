import { CheckCircleIcon, ClockIcon, MapPinIcon, XIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { Link } from "wouter";

import { api } from "@/lib/api";
import { LINES } from "@/lib/categories";
import { formatWhen } from "@/lib/dates";
import { formatRupees, totalFor } from "@/lib/money";
import type { EventItem } from "@/lib/types";
import { Button } from "@/ui/Button";
import { Stepper } from "@/ui/Stepper";

import { clampTickets, MAX_PER_BOOKING } from "./rules";

const plural = (n: number) => `${n} ${n === 1 ? "ticket" : "tickets"}`;

/**
 * Booking happens in a sheet beside the programme, so the list stays in view.
 * The total is shown before confirming: no fees appear later.
 */
export function BookingSheet({ event, onClose }: { event: EventItem; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const queryClient = useQueryClient();
  const [count, setCount] = useState("1");

  const ceiling = Math.max(1, Math.min(event.seats_available, MAX_PER_BOOKING));
  const tickets = clampTickets(Number(count) || 1, event.seats_available);
  const total = totalFor(event.price, tickets);
  const line = LINES[event.category];

  const book = useMutation({
    mutationFn: () => api.book(event.id, tickets),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["programme"] });
      void queryClient.invalidateQueries({ queryKey: ["bookings"] });
    },
  });

  useEffect(() => {
    const node = dialog.current;
    // Open once. No close() in a cleanup: unmounting removes the dialog from
    // the top layer anyway, and close() would fire onClose and unmount it
    // again under StrictMode's double-run effects.
    if (node && !node.open) node.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      className="sheet-in m-0 ml-auto h-dvh max-h-none w-full max-w-md bg-paper p-0 text-ink shadow-2xl"
    >
      <div className="flex h-full flex-col">
        <header className="relative bg-night px-6 pt-6 pb-7 text-moon">
          <span aria-hidden className="absolute inset-x-0 bottom-0 h-1.5" style={{ background: line.line }} />
          <div className="flex items-start justify-between gap-4">
            <p className="text-sm font-semibold" style={{ color: "var(--color-moon)" }}>
              {line.label}
            </p>
            <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className="-m-2 grid size-11 cursor-pointer place-items-center rounded-full hover:bg-night-raised">
              <XIcon className="size-5" aria-hidden />
            </button>
          </div>
          <h2 id={titleId} className="wide mt-2 text-3xl leading-tight font-bold">
            {event.name}
          </h2>
          <p className="mt-3 flex items-center gap-2 text-moon/85">
            <ClockIcon className="size-4 shrink-0" aria-hidden />
            {formatWhen(event.starts_at)}
          </p>
          <p className="mt-1 flex items-center gap-2 text-moon/85">
            <MapPinIcon className="size-4 shrink-0" aria-hidden />
            {event.venue}
          </p>
        </header>

        {book.isSuccess ? (
          <div className="flex flex-1 flex-col px-6 py-8">
            <CheckCircleIcon weight="fill" className="station-arrive size-14 text-good" aria-hidden />
            <h3 className="semi-wide mt-4 text-2xl font-bold">{plural(book.data.tickets)} booked</h3>
            <p className="mt-2 text-ink-soft">Show this reference at the door. It's also in My tickets.</p>
            <p className="wide tabular mt-6 rounded-2xl bg-card px-5 py-4 text-center text-3xl font-bold tracking-[0.08em] ring-1 ring-rule">
              {book.data.reference}
            </p>
            <p className="mt-4 text-ink-soft">
              Total paid at the venue: <span className="font-semibold text-ink">{formatRupees(book.data.total_price)}</span>
            </p>
            <div className="mt-auto flex flex-col gap-3 pt-8">
              <Link href="/tickets" className="inline-flex min-h-11 items-center justify-center rounded-full bg-night px-5 font-semibold text-moon hover:bg-night-raised">
                See my tickets
              </Link>
              <Button variant="quiet" onClick={() => dialog.current?.close()}>
                Done
              </Button>
            </div>
          </div>
        ) : (
          <form
            className="flex flex-1 flex-col px-6 py-8"
            onSubmit={(e) => {
              e.preventDefault();
              book.mutate();
            }}
          >
            <Stepper
              label="Tickets"
              noun="tickets"
              size="lg"
              min={1}
              max={ceiling}
              value={count}
              onChange={setCount}
            />
            <p className="mt-2 text-sm text-ink-soft">
              {event.seats_available <= MAX_PER_BOOKING
                ? `${event.seats_available} ${event.seats_available === 1 ? "seat" : "seats"} left.`
                : `Up to ${MAX_PER_BOOKING} per booking.`}
            </p>

            <dl className="mt-8 space-y-2 border-t border-rule pt-5">
              <div className="flex justify-between">
                <dt className="text-ink-soft">
                  {tickets} × {formatRupees(event.price)}
                </dt>
                <dd className="tabular">{formatRupees(total)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-soft">Booking fee</dt>
                <dd>None</dd>
              </div>
              <div className="flex items-baseline justify-between border-t border-rule pt-3">
                <dt className="font-semibold">Total</dt>
                <dd data-testid="total" className="wide tabular text-3xl font-bold">
                  {formatRupees(total)}
                </dd>
              </div>
            </dl>

            {book.isError && (
              <p role="alert" className="mt-5 rounded-xl bg-bad/10 px-4 py-3 text-sm font-medium text-bad">
                {book.error.message}
              </p>
            )}

            <div className="mt-auto pt-8">
              <Button type="submit" busy={book.isPending} className="w-full text-lg">
                {total === 0 ? `Book ${plural(tickets)} for free` : `Book ${plural(tickets)} for ${formatRupees(total)}`}
              </Button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
