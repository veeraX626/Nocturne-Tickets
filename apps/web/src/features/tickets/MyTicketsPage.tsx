import { CalendarBlankIcon, CheckCircleIcon, CreditCardIcon, MapPinIcon, TicketIcon, TimerIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Link } from "wouter";

import { PaymentStep } from "@/features/booking/PaymentStep";
import { api } from "@/lib/api";
import { cardLabel } from "@/lib/cards";
import { formatDay, formatTime, formatWhen } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import type { Booking } from "@/lib/types";
import { Button } from "@/ui/Button";
import { buttonBase, buttonStyles } from "@/ui/buttonStyles";
import { CategoryChip } from "@/ui/CategoryChip";
import { CoverImage } from "@/ui/CoverImage";
import { Modal } from "@/ui/Modal";
import { Perforation } from "@/ui/Perforation";
import { useSession } from "@/features/session/store";
import { ErrorPanel, LoadingRows } from "@/ui/States";
import { tabId } from "@/ui/tabId";
import { Tabs } from "@/ui/Tabs";

import { SeatPasses } from "./SeatPasses";

const tickets = (n: number) => `${n} ${n === 1 ? "ticket" : "tickets"}`;

const BADGE: Record<Booking["status"], { label: string; className: string }> = {
  confirmed: { label: "Confirmed", className: "bg-[#1f7a4d] text-cream" },
  pending: { label: "Awaiting payment", className: "bg-footlight text-[#24130A]" },
  cancelled: { label: "Cancelled", className: "bg-velvet/10 text-velvet/70" },
  expired: { label: "Expired", className: "bg-velvet/10 text-velvet/70" },
};

/** One line on where the money stands, if any changed hands. */
function MoneyLine({ booking }: { booking: Booking }) {
  const payment = booking.payment;
  let text: string | null = null;
  if (booking.status === "expired") {
    text = payment?.status === "refunded"
      ? `The payment came in after the hold ran out, so ${formatRupees(payment.refunded_amount)} was refunded to your ${cardLabel(payment)}.`
      : "Your seats were held but not paid for in time, so they went back on sale. Nothing was charged.";
  } else if (booking.status === "pending" && booking.hold_expires_at) {
    text = `Seats held until ${formatTime(booking.hold_expires_at)}. Pay to confirm them.`;
  } else if (payment?.status === "succeeded") {
    text = `Paid with ${cardLabel(payment)}.`;
  } else if (payment?.status === "refunded") {
    text = `Refunded ${formatRupees(payment.refunded_amount)} to ${cardLabel(payment)}.`;
  } else if (payment?.status === "refund_pending") {
    text = `A refund of ${formatRupees(payment.amount)} to your ${cardLabel(payment)} is on its way.`;
  }
  if (!text) return null;
  const Icon = booking.status === "pending" || booking.status === "expired" ? TimerIcon : CreditCardIcon;
  return (
    <p className="mt-2 flex items-start gap-2 text-sm text-haze">
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      {text}
    </p>
  );
}

function Pass({ booking }: { booking: Booking }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [paying, setPaying] = useState(false);
  const cancelled = booking.status === "cancelled" || booking.status === "expired";
  const badge = BADGE[booking.status];

  const cancel = useMutation({
    mutationFn: () => api.cancel(booking.id),
    onSuccess: (result) => {
      const refund = result.payment?.status === "refunded" || result.payment?.status === "refund_pending";
      toast.success(
        `Booking ${booking.reference} cancelled. ${tickets(booking.tickets)} went back on sale.` +
          (refund ? ` ${formatRupees(result.payment!.amount)} is being refunded.` : ""),
      );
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
        <MoneyLine booking={booking} />
        {booking.event.withdrawn && (
          <p className="mt-3 text-sm font-medium text-bad">Withdrawn by the organiser. Your booking was cancelled for you.</p>
        )}

        {booking.cancellable && (
          <div className="mt-5">
            {booking.status === "pending" && booking.payment && !confirming && (
              <Button className="mr-3" onClick={() => setPaying(true)}>
                Complete payment
              </Button>
            )}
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
            badge.className,
          )}
        >
          {badge.label}
        </span>
        <div>
          <p className="text-xs text-velvet/65">Reference</p>
          <p className="tabular text-2xl font-semibold tracking-[0.1em]">{booking.reference}</p>
          <p className="mt-2 text-sm text-velvet/70">
            {booking.status === "confirmed"
              ? `${tickets(booking.issued_tickets?.length ?? booking.tickets)} with QR passes below`
              : booking.status === "pending"
                ? "Passes are issued once payment is verified"
                : "No passes: nothing to show at the door"}
          </p>
        </div>
      </div>

      {paying && (
        <Modal title="Complete payment" onClose={() => setPaying(false)}>
          <p className="mt-2 text-haze">
            {tickets(booking.tickets)} for {booking.event.name}, reference <span className="tabular font-semibold text-cream">{booking.reference}</span>.
          </p>
          <div className="mt-6">
            <PaymentStep
              booking={booking}
              onPaid={() => {
                setPaying(false);
                toast.success(`Payment received. Booking ${booking.reference} is confirmed.`);
                void queryClient.invalidateQueries({ queryKey: ["bookings"] });
              }}
            />
          </div>
        </Modal>
      )}
    </article>
  );
}

/**
 * Back from Stripe's checkout page (?payment=ID): ask the API to check with
 * Stripe straight away rather than wait for the webhook, then tidy the URL.
 */
function ReturnFromCheckout() {
  const queryClient = useQueryClient();
  const [paymentId] = useState(() => {
    const raw = new URLSearchParams(window.location.search).get("payment");
    return raw && /^\d+$/.test(raw) ? Number(raw) : null;
  });
  const sync = useQuery({
    queryKey: ["payment-sync", paymentId],
    queryFn: () => api.syncPayment(paymentId!),
    enabled: paymentId !== null,
    staleTime: Infinity,
    retry: false,
  });

  useEffect(() => {
    if (paymentId === null || sync.isPending) return;
    void queryClient.invalidateQueries({ queryKey: ["bookings"] });
    window.history.replaceState(window.history.state, "", window.location.pathname);
  }, [paymentId, sync.isPending, queryClient]);

  if (paymentId === null || sync.isPending) return null;
  const booking = sync.data;
  const [tone, text] = !booking
    ? (["bad", "We couldn't check that payment just now. It will update here on its own once the payment provider tells us."] as const)
    : booking.status === "confirmed"
      ? (["good", `Payment received. Booking ${booking.reference} is confirmed.`] as const)
      : booking.status === "pending"
        ? (["wait", `Payment not finished yet. Your seats stay held${booking.hold_expires_at ? ` until ${formatTime(booking.hold_expires_at)}` : ""}.`] as const)
        : (["bad", `Booking ${booking.reference} is ${booking.status}. Nothing more was charged.`] as const);
  return (
    <p
      role="status"
      className={clsx(
        "pop-in mt-8 flex items-center gap-3 rounded-2xl border px-5 py-4 font-medium",
        tone === "good" && "border-[#1f7a4d]/60 bg-[#1f7a4d]/15",
        tone === "wait" && "border-footlight/40 bg-footlight/10",
        tone === "bad" && "border-bad/40 bg-bad/10 text-bad",
      )}
    >
      <CheckCircleIcon className="size-6 shrink-0" weight={tone === "good" ? "fill" : "regular"} aria-hidden />
      {text}
    </p>
  );
}

type Shelf = "all" | "upcoming" | "past" | "cancelled";

/** Which shelf a booking sits on. A confirmed booking that can no longer be cancelled has started. */
function shelfOf(booking: Booking): Exclude<Shelf, "all"> {
  if (booking.status === "cancelled" || booking.status === "expired") return "cancelled";
  return booking.cancellable ? "upcoming" : "past";
}

const EMPTY_SHELF: Record<Exclude<Shelf, "all">, string> = {
  upcoming: "Nothing coming up. Anything you book next lands here.",
  past: "No past events yet.",
  cancelled: "No cancelled bookings.",
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

/** The signed-in guest and what they hold. */
function AccountCard({ upcomingTickets }: { upcomingTickets: number }) {
  const user = useSession((s) => s.user);
  if (!user) return null;
  return (
    <section aria-label="Your account" className="flex w-full min-w-0 items-center gap-4 sm:w-auto sm:max-w-md rounded-3xl bg-stalls px-5 py-4 ring-1 ring-seam">
      <span aria-hidden className="display grid size-12 shrink-0 place-items-center rounded-full bg-footlight text-xl text-[#24130A]">
        {initials(user.full_name)}
      </span>
      <div className="min-w-0">
        <p className="truncate font-semibold">{user.full_name}</p>
        <p className="truncate text-sm text-haze">{user.email}</p>
      </div>
      <p className="ml-auto shrink-0 border-l border-seam pl-4 text-right text-sm whitespace-nowrap text-haze">
        <span className="display tabular block text-3xl text-cream">{upcomingTickets}</span>
        {upcomingTickets === 1 ? "ticket held" : "tickets held"}
      </p>
    </section>
  );
}

export function MyTicketsPage() {
  const bookings = useQuery({ queryKey: ["bookings"], queryFn: api.myBookings });
  const [shelf, setShelf] = useState<Shelf>("all");
  const list = bookings.data ?? [];
  const live = list.filter((b) => b.cancellable && b.status === "confirmed");
  const count = (s: Exclude<Shelf, "all">) => list.filter((b) => shelfOf(b) === s).length;
  const shown = shelf === "all" ? list : list.filter((b) => shelfOf(b) === shelf);

  return (
    <div className="page max-w-6xl pt-28 sm:pt-32">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="display text-5xl sm:text-7xl">My tickets</h1>
          <p className="mt-3 text-lg text-haze">
            {list.length === 0
              ? "Bookings you make appear here with their reference."
              : `${live.length} coming up. You can cancel any booking until its event starts.`}
          </p>
        </div>
        <AccountCard upcomingTickets={live.reduce((sum, b) => sum + b.tickets, 0)} />
      </div>

      <ReturnFromCheckout />

      {list.length > 0 && (
        <div className="mt-10">
          <Tabs<Shelf>
            label="Show bookings"
            idBase="shelf"
            panelId="shelf-panel"
            value={shelf}
            onChange={setShelf}
            options={[
              { value: "all", label: "All", count: list.length },
              { value: "upcoming", label: "Upcoming", count: count("upcoming") },
              { value: "past", label: "Past", count: count("past") },
              { value: "cancelled", label: "Cancelled", count: count("cancelled") },
            ]}
          />
        </div>
      )}

      <div className={list.length > 0 ? "mt-8" : "mt-12"}>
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
          <div id="shelf-panel" role="tabpanel" aria-labelledby={tabId("shelf", shelf)}>
            {shown.length === 0 && shelf !== "all" ? (
              <p className="rounded-3xl border border-dashed border-seam px-6 py-12 text-center text-haze">{EMPTY_SHELF[shelf]}</p>
            ) : (
              <ul className="space-y-5">
                {shown.map((booking) => (
                  <li key={booking.id}>
                    <Pass booking={booking} />
                    {(booking.issued_tickets?.length ?? 0) > 0 && (
                      <details open={booking.status === "confirmed" && booking.cancellable} className="group mt-3 rounded-3xl bg-stalls/60 px-5 py-4 ring-1 ring-seam">
                        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 font-semibold">
                          <span>
                            QR passes for {booking.reference}{" "}
                            <span className="font-normal text-haze">({tickets(booking.issued_tickets!.length)})</span>
                          </span>
                          <span aria-hidden className="text-haze transition-transform group-open:rotate-180">⌄</span>
                        </summary>
                        <SeatPasses booking={booking} />
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
