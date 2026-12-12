import { CalendarBlankIcon, MapPinIcon, TicketIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { useState } from "react";
import { toast } from "sonner";
import { Link } from "wouter";

import { api } from "@/lib/api";
import { formatDay, formatWhen } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import type { Booking } from "@/lib/types";
import { Barcode } from "@/ui/Barcode";
import { Button } from "@/ui/Button";
import { buttonBase, buttonStyles } from "@/ui/buttonStyles";
import { CategoryChip } from "@/ui/CategoryChip";
import { CoverImage } from "@/ui/CoverImage";
import { Perforation } from "@/ui/Perforation";
import { ErrorPanel, LoadingRows } from "@/ui/States";

const tickets = (n: number) => `${n} ${n === 1 ? "ticket" : "tickets"}`;

function Pass({ booking }: { booking: Booking }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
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
      className="lift flex flex-col overflow-hidden rounded-3xl bg-stalls ring-1 ring-cream/8 md:flex-row"
    >
      <div className="photo-frame relative h-36 shrink-0 md:h-auto md:w-52">
        <CoverImage event={booking.event} sizes="(min-width: 768px) 13rem, 100vw" className={clsx(cancelled && "brightness-50 grayscale")} />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-stalls/80 to-transparent md:bg-gradient-to-r md:from-transparent md:to-stalls/40" />
        <CategoryChip category={booking.event.category} className="absolute bottom-3 left-3 md:top-3 md:bottom-auto" />
      </div>

      <div className="min-w-0 flex-1 px-6 py-6">
        <h2 className={clsx("display text-3xl leading-tight", cancelled && "text-cream/60 line-through decoration-1")}>{booking.event.name}</h2>
        <p className="mt-3 flex items-center gap-2 text-cream/90">
          <CalendarBlankIcon className="size-4 shrink-0" aria-hidden />
          {formatWhen(booking.event.starts_at)}
        </p>
        <p className="mt-1 flex items-start gap-2 text-haze">
          <MapPinIcon className="mt-1 size-4 shrink-0" aria-hidden />
          {booking.event.venue}
        </p>
        <p className="mt-3 text-sm text-haze">
          <span className="tabular font-medium text-cream">{tickets(booking.tickets)}</span> for{" "}
          <span className="tabular font-medium text-cream">{formatRupees(booking.total_price)}</span>, booked {formatDay(booking.booked_at)}
        </p>
        {booking.event.withdrawn && (
          <p className="mt-3 text-sm font-medium text-bad">Withdrawn by the organiser. Your booking was cancelled for you.</p>
        )}

        {booking.cancellable && (
          <div className="mt-5">
            {confirming ? (
              <div className="pop-in flex flex-wrap items-center gap-3 rounded-2xl border border-bad/30 bg-bad/8 p-3 pl-4">
                <p className="mr-auto text-sm font-medium">Cancel {tickets(booking.tickets)}? The seats go back on sale.</p>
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
      </div>

      <Perforation vertical behind="var(--color-velvet)" className="hidden bg-cream md:block" />
      <Perforation behind="var(--color-velvet)" className="bg-cream md:hidden" />

      <div className="flex shrink-0 flex-col justify-between gap-4 bg-cream px-6 py-6 text-velvet md:w-60">
        <span
          className={clsx(
            "self-start rounded-full px-3 py-1 text-sm font-semibold",
            cancelled ? "bg-velvet/10 text-velvet/70" : "bg-[#1f7a4d] text-cream",
          )}
        >
          {cancelled ? "Cancelled" : "Confirmed"}
        </span>
        <div>
          <p className="text-xs text-velvet/65">Reference</p>
          <p className="tabular text-2xl font-semibold tracking-[0.1em]">{booking.reference}</p>
          <Barcode value={booking.reference} className={clsx("mt-3 h-10", cancelled && "opacity-30")} />
        </div>
      </div>
    </article>
  );
}

export function MyTicketsPage() {
  const bookings = useQuery({ queryKey: ["bookings"], queryFn: api.myBookings });
  const list = bookings.data ?? [];
  const live = list.filter((b) => b.cancellable);

  return (
    <div className="page max-w-6xl pt-28 sm:pt-32">
      <h1 className="display text-5xl sm:text-7xl">My tickets</h1>
      <p className="mt-3 text-lg text-haze">
        {list.length === 0
          ? "Bookings you make appear here with their reference."
          : `${live.length} coming up. You can cancel any booking until its event starts.`}
      </p>

      <div className="mt-12">
        {bookings.isPending ? (
          <LoadingRows rows={2} />
        ) : bookings.isError ? (
          <ErrorPanel error={bookings.error} onRetry={() => bookings.refetch()} />
        ) : list.length === 0 ? (
          <div className="flex flex-col items-center rounded-3xl border border-dashed border-seam px-6 py-16 text-center">
            <TicketIcon className="size-12 text-footlight" weight="duotone" aria-hidden />
            <p className="display mt-4 text-3xl">No bookings yet.</p>
            <p className="mt-2 text-haze">Pick something from the programme and your ticket lands here.</p>
            <Link href="/" className={clsx(buttonBase, buttonStyles.primary, "mt-6 px-6")}>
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
