import { ClockIcon, MapPinIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { useState } from "react";
import { toast } from "sonner";
import { Link } from "wouter";

import { api } from "@/lib/api";
import { LINES } from "@/lib/categories";
import { formatDay, formatWhen } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import type { Booking } from "@/lib/types";
import { Button } from "@/ui/Button";
import { ErrorPanel, LoadingRows } from "@/ui/States";

const tickets = (n: number) => `${n} ${n === 1 ? "ticket" : "tickets"}`;

function Pass({ booking }: { booking: Booking }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const line = LINES[booking.event.category];
  const cancelled = booking.status === "cancelled";

  const cancel = useMutation({
    mutationFn: () => api.cancel(booking.id),
    onSuccess: () => {
      toast.success(`Booking ${booking.reference} cancelled. ${tickets(booking.tickets)} went back on sale.`);
      setConfirming(false);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["bookings"] });
      void queryClient.invalidateQueries({ queryKey: ["programme"] });
    },
  });

  return (
    <article
      aria-label={`Booking ${booking.reference}`}
      className={clsx("relative overflow-hidden rounded-3xl bg-card ring-1 ring-rule", cancelled && "opacity-80")}
    >
      <span aria-hidden className="absolute inset-y-0 left-0 w-2" style={{ background: cancelled ? "var(--color-rule)" : line.line }} />
      <div className="grid gap-6 py-6 pr-6 pl-8 sm:grid-cols-[1fr_auto]">
        <div className="min-w-0">
          <p className="text-sm font-semibold" style={{ color: line.ink }}>
            {line.label}
          </p>
          <h2 className={clsx("semi-wide mt-1 text-2xl font-bold", cancelled && "line-through decoration-2")}>{booking.event.name}</h2>
          <p className="mt-2 flex items-center gap-2 text-ink-soft">
            <ClockIcon className="size-4 shrink-0" aria-hidden />
            {formatWhen(booking.event.starts_at)}
          </p>
          <p className="mt-1 flex items-start gap-2 text-ink-soft">
            <MapPinIcon className="mt-1 size-4 shrink-0" aria-hidden />
            {booking.event.venue}
          </p>
          {booking.event.withdrawn && (
            <p className="mt-3 text-sm font-medium text-bad">Withdrawn by the organiser. Your booking was cancelled for you.</p>
          )}
        </div>

        <div className="flex flex-col gap-1 sm:items-end sm:text-right">
          <span
            className={clsx(
              "self-start rounded-full px-3 py-1 text-sm font-semibold sm:self-end",
              cancelled ? "bg-rule text-ink-soft" : "bg-good/12 text-good",
            )}
          >
            {cancelled ? "Cancelled" : "Confirmed"}
          </span>
          <p className="wide tabular mt-2 text-2xl font-bold tracking-[0.06em]">{booking.reference}</p>
          <p className="tabular text-ink-soft">
            {tickets(booking.tickets)} for {formatRupees(booking.total_price)}
          </p>
          <p className="text-sm text-ink-soft">Booked {formatDay(booking.booked_at)}</p>
        </div>
      </div>

      {booking.cancellable && (
        <div className="border-t border-rule px-8 py-4">
          {confirming ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="mr-auto font-medium">Cancel {tickets(booking.tickets)}? The seats go back on sale.</p>
              <Button variant="quiet" onClick={() => setConfirming(false)}>
                Keep it
              </Button>
              <Button variant="danger" busy={cancel.isPending} onClick={() => cancel.mutate()}>
                Yes, cancel {tickets(booking.tickets)}
              </Button>
            </div>
          ) : (
            <Button variant="quiet" onClick={() => setConfirming(true)}>
              Cancel booking
            </Button>
          )}
          {cancel.isError && (
            <p role="alert" className="mt-3 text-sm font-medium text-bad">
              {cancel.error.message}
            </p>
          )}
        </div>
      )}
    </article>
  );
}

export function MyTicketsPage() {
  const bookings = useQuery({ queryKey: ["bookings"], queryFn: api.myBookings });
  const list = bookings.data ?? [];
  const upcoming = list.filter((b) => b.cancellable).length;

  return (
    <div className="max-w-4xl">
      <h1 className="wide text-5xl font-extrabold sm:text-6xl">My tickets</h1>
      <p className="mt-3 text-lg text-ink-soft">
        {list.length === 0
          ? "Bookings you make appear here with their reference."
          : `${upcoming} still cancellable. You can cancel any booking until its event starts.`}
      </p>

      <div className="mt-10">
        {bookings.isPending ? (
          <LoadingRows />
        ) : bookings.isError ? (
          <ErrorPanel error={bookings.error} onRetry={() => bookings.refetch()} />
        ) : list.length === 0 ? (
          <div className="rounded-3xl border-2 border-dashed border-rule px-6 py-14 text-center">
            <p className="semi-wide text-xl font-bold">No bookings yet.</p>
            <Link href="/" className="mt-5 inline-flex min-h-11 items-center rounded-full bg-night px-6 font-semibold text-moon hover:bg-night-raised">
              Browse what's on
            </Link>
          </div>
        ) : (
          <ul className="space-y-5">
            {list.map((booking) => (
              <li key={booking.id}>
                <Pass booking={booking} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
