import { CheckCircleIcon, QrCodeIcon, XCircleIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { useRef, useState } from "react";

import { api } from "@/lib/api";
import { formatTime } from "@/lib/dates";
import { ProblemError } from "@/lib/http";
import type { DoorAdmission, DoorCount } from "@/lib/types";
import { Button } from "@/ui/Button";

type Verdict =
  | { kind: "admitted"; admission: DoorAdmission }
  | { kind: "refused"; title: string; detail: string };

/** Why the door said no, in words a steward can act on. */
function refusal(error: Error): Verdict {
  if (!(error instanceof ProblemError)) return { kind: "refused", title: "Could not check", detail: error.message };
  const extras = error.extras as { checked_in_at?: string | null; guest_name?: string; event_name?: string };
  switch (error.slug) {
    case "already-checked-in":
      return {
        kind: "refused",
        title: "Already checked in",
        detail: `${extras.guest_name ?? "This guest"} was admitted at ${extras.checked_in_at ? formatTime(extras.checked_in_at) : "an earlier scan"}${extras.event_name ? ` for ${extras.event_name}` : ""}. Do not admit again.`,
      };
    case "ticket-cancelled":
      return { kind: "refused", title: "Cancelled ticket", detail: error.message };
    case "invalid-ticket-signature":
      return { kind: "refused", title: "Forged or altered QR", detail: error.message };
    case "not-found":
      return { kind: "refused", title: "Unknown ticket", detail: error.message };
    default:
      return { kind: "refused", title: "Not admitted", detail: error.message };
  }
}

function Tally({ count, scope }: { count: DoorCount; scope: string }) {
  const share = count.admissible === 0 ? 0 : Math.round((count.checked_in / count.admissible) * 100);
  return (
    <div className="rounded-3xl bg-stalls p-5 ring-1 ring-seam">
      <p className="text-sm text-haze">{scope}</p>
      <p className="mt-1">
        <span className="display tabular text-5xl">{count.checked_in}</span>
        <span className="tabular text-haze"> of {count.admissible} checked in</span>
      </p>
      <div
        role="progressbar"
        aria-label={`${count.checked_in} of ${count.admissible} tickets checked in`}
        aria-valuemin={0}
        aria-valuemax={count.admissible}
        aria-valuenow={count.checked_in}
        className="mt-4 h-2 overflow-hidden rounded-full bg-velvet"
      >
        <div className="h-full rounded-full bg-good transition-[width] duration-500" style={{ width: `${share}%` }} />
      </div>
    </div>
  );
}

/**
 * Door check-in: scan a pass with a USB/Bluetooth scanner (it types the QR
 * payload and presses Enter) or type the code printed under the QR. The
 * verdict stays on screen until the next scan, in words and colour.
 */
export function DoorPanel() {
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const totals = useQuery({ queryKey: ["door-count"], queryFn: () => api.doorCount() });

  const check = useMutation({
    mutationFn: (scanned: string) => api.checkIn(scanned),
    onSuccess: (admission) => setVerdict({ kind: "admitted", admission }),
    onError: (error) => setVerdict(refusal(error)),
    onSettled: () => {
      setCode("");
      input.current?.focus();
      void queryClient.invalidateQueries({ queryKey: ["door-count"] });
    },
  });

  const admitted = verdict?.kind === "admitted" ? verdict.admission : null;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-5">
        <form
          className="rounded-3xl bg-stalls p-5 ring-1 ring-seam"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.trim()) check.mutate(code.trim());
          }}
        >
          <label htmlFor="door-code" className="flex items-center gap-2 font-semibold">
            <QrCodeIcon className="size-5 text-footlight" aria-hidden />
            Scan a pass or type its ticket code
          </label>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <input
              ref={input}
              id="door-code"
              autoFocus
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="NCT-K7QF-2MXD-9PRT"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              aria-describedby="door-hint"
              className="tabular min-h-12 flex-1 rounded-2xl border border-seam bg-velvet px-4 text-lg tracking-[0.06em] text-cream placeholder:text-haze/60 focus:border-footlight focus:outline-none"
            />
            <Button type="submit" busy={check.isPending} disabled={!code.trim()} className="min-h-12 px-6">
              Check in
            </Button>
          </div>
          <p id="door-hint" className="mt-2 text-sm text-haze">
            Scanners type the QR's contents and press Enter. Each pass admits one person, once.
          </p>
        </form>

        {verdict && (
          <div
            role={verdict.kind === "admitted" ? "status" : "alert"}
            className={clsx(
              "pop-in flex items-start gap-4 rounded-3xl border-2 p-6",
              verdict.kind === "admitted" ? "border-good bg-good/15" : "border-bad bg-bad/15",
            )}
          >
            {verdict.kind === "admitted" ? (
              <CheckCircleIcon className="size-12 shrink-0 text-good" weight="fill" aria-hidden />
            ) : (
              <XCircleIcon className="size-12 shrink-0 text-bad" weight="fill" aria-hidden />
            )}
            <div className="min-w-0">
              <p className="display text-3xl">{verdict.kind === "admitted" ? "Admit" : verdict.title}</p>
              {admitted ? (
                <p className="mt-1 text-cream/90">
                  <span className="font-semibold">{admitted.ticket.guest_name}</span>, seat {admitted.ticket.seat_number} of{" "}
                  {admitted.ticket.seats} for {admitted.ticket.event.name}.{" "}
                  <span className="tabular text-haze">{admitted.ticket.ticket_code}</span>
                </p>
              ) : (
                verdict.kind === "refused" && <p className="mt-1 text-cream/90">{verdict.detail}</p>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-4">
        {admitted && <Tally count={admitted.count} scope={admitted.ticket.event.name} />}
        {totals.data && <Tally count={totals.data} scope="All events" />}
      </div>
    </div>
  );
}
