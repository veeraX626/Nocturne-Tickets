import { CheckCircleIcon, PrinterIcon, ProhibitIcon, SealCheckIcon } from "@phosphor-icons/react";
import clsx from "clsx";
import { useRef } from "react";

import { formatDay, formatTime, formatWhen } from "@/lib/dates";
import type { Booking, SeatPass, TicketStatus } from "@/lib/types";
import { QrCode } from "@/ui/QrCode";

const STATUS: Record<TicketStatus, { label: string; icon: typeof SealCheckIcon; className: string }> = {
  valid: { label: "Valid", icon: SealCheckIcon, className: "bg-[#1f7a4d] text-cream" },
  checked_in: { label: "Checked in", icon: CheckCircleIcon, className: "bg-velvet text-cream" },
  cancelled: { label: "Cancelled", icon: ProhibitIcon, className: "bg-bad/15 text-bad" },
};

/** Print just `node`: everything else on the page is hidden for the print run. */
function printOnly(node: HTMLElement | null) {
  if (!node) return;
  node.classList.add("printing-pass");
  document.body.classList.add("print-mode");
  const done = () => {
    node.classList.remove("printing-pass");
    document.body.classList.remove("print-mode");
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
}

function SeatCard({ booking, pass }: { booking: Booking; pass: SeatPass }) {
  const card = useRef<HTMLElement>(null);
  const status = STATUS[pass.status];
  const StatusIcon = status.icon;
  const usable = pass.status === "valid";

  return (
    <article
      ref={card}
      aria-label={`Seat ${pass.seat_number} of ${pass.seats}, ${status.label}`}
      className="seat-pass flex flex-col items-center rounded-3xl bg-cream px-5 pt-5 pb-4 text-velvet shadow-xl"
    >
      <div className="flex w-full items-center justify-between gap-3">
        <p className="text-sm font-semibold">
          Seat {pass.seat_number} <span className="font-normal text-velvet/65">of {pass.seats}</span>
        </p>
        <span className={clsx("flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", status.className)}>
          <StatusIcon className="size-3.5" weight="fill" aria-hidden />
          {status.label}
        </span>
      </div>
      <p className="print-only mt-3 w-full text-left">
        <span className="display block text-2xl leading-tight">{booking.event.name}</span>
        <span className="block text-sm">{formatWhen(booking.event.starts_at)}</span>
        <span className="block text-sm">{booking.event.venue}</span>
      </p>
      <QrCode
        value={pass.qr_token}
        label={`QR code for ${booking.event.name}, seat ${pass.seat_number} of ${pass.seats}, ticket ${pass.ticket_code}`}
        className={clsx("mt-4", !usable && "opacity-25 grayscale")}
      />
      <p className="tabular mt-3 text-sm font-semibold tracking-[0.08em]">{pass.ticket_code}</p>
      <p className="mt-0.5 text-xs text-velvet/65">
        {pass.status === "checked_in" && pass.checked_in_at
          ? `Admitted ${formatDay(pass.checked_in_at)}, ${formatTime(pass.checked_in_at)}`
          : pass.status === "cancelled"
            ? "This pass no longer admits anyone"
            : `Booking ${booking.reference}`}
      </p>
      {usable && (
        <button
          type="button"
          onClick={() => printOnly(card.current)}
          className="no-print press mt-3 flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-semibold text-velvet ring-1 ring-velvet/20 hover:ring-velvet/60"
        >
          <PrinterIcon className="size-4" aria-hidden />
          Print pass
        </button>
      )}
    </article>
  );
}

/** Every seat's pass for a confirmed booking: one QR each, scanned once at the door. */
export function SeatPasses({ booking }: { booking: Booking }) {
  const passes = booking.issued_tickets ?? [];
  if (passes.length === 0) return null;
  return (
    <section aria-label={`QR passes for booking ${booking.reference}`} className="mt-4">
      <p className="text-sm text-haze">Each seat has its own QR pass. Show it at the door: each one admits one person, once.</p>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {passes.map((pass) => (
          <li key={pass.id}>
            <SeatCard booking={booking} pass={pass} />
          </li>
        ))}
      </ul>
    </section>
  );
}
