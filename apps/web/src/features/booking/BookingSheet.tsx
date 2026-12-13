import { CalendarBlankIcon, MapPinIcon, XIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation } from "wouter";

import { useAccount } from "@/features/session/store";

import { api, idempotencyKey } from "@/lib/api";
import { cardLabel } from "@/lib/cards";
import { LINES } from "@/lib/categories";
import { formatWhen } from "@/lib/dates";
import { formatRupees, totalFor } from "@/lib/money";
import type { Booking, EventItem } from "@/lib/types";
import { Button } from "@/ui/Button";
import { buttonBase, buttonStyles } from "@/ui/buttonStyles";
import { CategoryChip } from "@/ui/CategoryChip";
import { CoverImage } from "@/ui/CoverImage";
import { Perforation } from "@/ui/Perforation";
import { Stepper } from "@/ui/Stepper";

import { PaymentStep } from "./PaymentStep";
import { clampTickets, MAX_PER_BOOKING } from "./rules";

const plural = (n: number) => `${n} ${n === 1 ? "ticket" : "tickets"}`;

/** The ticket that comes out of the printer once a booking is confirmed. */
function IssuedTicket({ event, booking }: { event: EventItem; booking: Booking }) {
  return (
    <div className="issue overflow-hidden rounded-3xl bg-cream text-velvet shadow-2xl">
      <div aria-hidden className="h-2" style={{ background: LINES[event.category].colour }} />
      <div className="px-6 pt-5 pb-6">
        <p className="display text-2xl leading-tight">{event.name}</p>
        <p className="mt-2 text-sm text-velvet/75">{formatWhen(event.starts_at)}</p>
        <p className="text-sm text-velvet/75">{event.venue}</p>
        <div className="mt-4 flex justify-between text-sm">
          <span>{plural(booking.tickets)}</span>
          <span className="tabular font-semibold">{formatRupees(booking.total_price)}</span>
        </div>
        {booking.payment?.status === "succeeded" && (
          <p className="mt-1 text-right text-xs text-velvet/70">Paid with {cardLabel(booking.payment)}</p>
        )}
      </div>
      <Perforation behind="var(--color-stalls)" />
      <div className="px-6 pt-5 pb-6 text-center">
        <p className="text-xs text-velvet/70">Reference</p>
        <p className="tabular mt-1 text-3xl font-semibold tracking-[0.12em]">{booking.reference}</p>
        <p className="mx-auto mt-3 max-w-[28ch] text-sm text-velvet/75">
          {plural(booking.tickets)}, each with its own QR pass, {booking.tickets === 1 ? "is" : "are"} waiting in My tickets.
        </p>
      </div>
    </div>
  );
}

/**
 * Booking happens in a sheet beside the programme, so the list stays in view.
 * The total is shown before confirming: no fees appear later.
 */
/** Remembered across sign-in, so the guest comes back to the event they chose. */
export const RESUME_KEY = "nocturne.resume-event";

export function BookingSheet({ event, onClose }: { event: EventItem; onClose(): void }) {
  const account = useAccount();
  const [, navigate] = useLocation();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const queryClient = useQueryClient();
  const [count, setCount] = useState("1");
  const [paid, setPaid] = useState<Booking | null>(null);

  const ceiling = Math.max(1, Math.min(event.seats_available, MAX_PER_BOOKING));
  const tickets = clampTickets(Number(count) || 1, event.seats_available);
  const total = totalFor(event.price, tickets);

  const book = useMutation({
    mutationFn: () => api.book(event.id, tickets, idempotencyKey()),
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
      className="sheet-in m-0 ml-auto h-dvh max-h-none w-full max-w-md overflow-y-auto border-l border-seam bg-stalls p-0 text-cream shadow-2xl"
    >
      <div className="flex min-h-full flex-col">
        <header className="relative isolate min-h-64 overflow-hidden px-6 pt-6 pb-6">
          <div className="absolute inset-0 -z-10">
            <CoverImage event={event} sizes="28rem" eager />
            <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-stalls via-stalls/55 to-velvet/30" />
          </div>
          <div className="flex items-start justify-between gap-4">
            <CategoryChip category={event.category} />
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              aria-label="Close"
              className="press -m-1 grid size-11 cursor-pointer place-items-center rounded-full bg-velvet/60 ring-1 ring-cream/15 backdrop-blur hover:ring-cream/50"
            >
              <XIcon className="size-5" aria-hidden />
            </button>
          </div>
          <h2 id={titleId} className="display mt-28 text-4xl leading-[1.02]">
            {event.name}
          </h2>
          <p className="mt-3 flex items-center gap-2 text-cream/90">
            <CalendarBlankIcon className="size-4 shrink-0" aria-hidden />
            {formatWhen(event.starts_at)}
          </p>
          <p className="mt-1 flex items-start gap-2 text-haze">
            <MapPinIcon className="mt-1 size-4 shrink-0" aria-hidden />
            {event.venue}
          </p>
        </header>

        {book.isSuccess && book.data.status === "pending" && !paid ? (
          <div className="flex flex-1 flex-col px-6 pt-2 pb-8">
            <PaymentStep
              booking={book.data}
              onPaid={(booking) => {
                setPaid(booking);
                void queryClient.invalidateQueries({ queryKey: ["bookings"] });
              }}
            />
          </div>
        ) : book.isSuccess ? (
          <div className="flex flex-1 flex-col px-6 pt-2 pb-8">
            <h3 className="display text-3xl">{plural((paid ?? book.data).tickets)} booked</h3>
            <p className="mt-2 text-haze">Your QR passes are ready in My tickets: one per seat, scanned at the door.</p>
            <div className="mt-6 [perspective:800px]">
              <IssuedTicket event={event} booking={paid ?? book.data} />
            </div>
            <div className="mt-auto flex flex-col gap-3 pt-8">
              <Link href="/tickets" className={clsx(buttonBase, buttonStyles.primary)}>
                Show my QR passes
              </Link>
              <Button variant="quiet" onClick={() => dialog.current?.close()}>
                Done
              </Button>
            </div>
          </div>
        ) : (
          <form
            className="flex flex-1 flex-col px-6 pt-2 pb-8"
            onSubmit={(e) => {
              e.preventDefault();
              if (!account) {
                // Browsing is open; holding seats needs an account.
                sessionStorage.setItem(RESUME_KEY, String(event.id));
                navigate("/sign-in");
                return;
              }
              book.mutate();
            }}
          >
            <div className="rounded-3xl border border-seam bg-velvet/50 p-5">
              <div className="flex items-end justify-between gap-4">
                <Stepper label="Tickets" noun="tickets" size="lg" min={1} max={ceiling} value={count} onChange={setCount} />
                <p className="pb-3 text-right text-sm text-haze">
                  {event.seats_available <= MAX_PER_BOOKING
                    ? `${event.seats_available} ${event.seats_available === 1 ? "seat" : "seats"} left`
                    : `Up to ${MAX_PER_BOOKING} per booking`}
                </p>
              </div>

              <dl className="mt-6 space-y-2 border-t border-seam pt-5">
                <div className="flex justify-between">
                  <dt className="text-haze">
                    {tickets} × {formatRupees(event.price)}
                  </dt>
                  <dd className="tabular">{formatRupees(total)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-haze">Booking fee</dt>
                  <dd>None</dd>
                </div>
                <div className="flex items-baseline justify-between border-t border-seam pt-4">
                  <dt className="font-semibold">Total</dt>
                  <dd data-testid="total" className="tabular text-4xl font-semibold tracking-tight">
                    {formatRupees(total)}
                  </dd>
                </div>
              </dl>
            </div>

            {book.isError && (
              <p role="alert" className="mt-5 rounded-2xl border border-bad/40 bg-bad/10 px-4 py-3 text-sm font-medium text-bad">
                {book.error.message}
              </p>
            )}

            <div className="mt-auto pt-8">
              <Button type="submit" busy={book.isPending} className="min-h-14 w-full text-lg">
                {!account
                  ? `Sign in to book ${plural(tickets)}`
                  : total === 0
                    ? `Book ${plural(tickets)} for free`
                    : `Book ${plural(tickets)} for ${formatRupees(total)}`}
              </Button>
              <p className="mt-3 text-center text-sm text-haze">
                {!account
                  ? "Browsing is open to everyone. Sign in or join free to hold seats; we'll bring you back here."
                  : total === 0
                  ? "You can cancel until the event starts."
                  : "Your seats are held while you pay. Cancel before the event for a full refund."}
              </p>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
