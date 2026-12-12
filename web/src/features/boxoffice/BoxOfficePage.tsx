import { ArmchairIcon, PencilSimpleIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { useState } from "react";
import { toast } from "sonner";

import { api } from "@/lib/api";
import { LINES } from "@/lib/categories";
import { formatDay, formatTime } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import { useNowUntilNext } from "@/lib/useNow";
import type { EventItem } from "@/lib/types";
import { Button } from "@/ui/Button";
import { Modal } from "@/ui/Modal";
import { useCloseModal } from "@/ui/modalContext";
import { ErrorPanel, LoadingRows } from "@/ui/States";
import { Stepper } from "@/ui/Stepper";

import { EventForm } from "./EventForm";

type Editor = { kind: "closed" } | { kind: "new" } | { kind: "edit"; event: EventItem };

function AddSeats({ event, onClose }: { event: EventItem; onClose(): void }) {
  const queryClient = useQueryClient();
  const [seats, setSeats] = useState("10");
  const count = Math.max(1, Math.floor(Number(seats) || 0));
  const add = useMutation({
    mutationFn: () => api.addSeats(event.id, count),
    onSuccess: (updated) => {
      toast.success(`${updated.name} now has ${updated.seats_available} seats on sale.`);
      void queryClient.invalidateQueries({ queryKey: ["boxoffice"] });
      void queryClient.invalidateQueries({ queryKey: ["programme"] });
    },
  });

  return (
    <Modal title={`Add seats to ${event.name}`} onClose={onClose}>
      <AddSeatsForm event={event} count={count} seats={seats} setSeats={setSeats} add={add} />
    </Modal>
  );
}

function AddSeatsForm({
  event,
  count,
  seats,
  setSeats,
  add,
}: {
  event: EventItem;
  count: number;
  seats: string;
  setSeats(value: string): void;
  add: ReturnType<typeof useMutation<EventItem, Error, void>>;
}) {
  const close = useCloseModal();
  return (
        <form
          className="mt-5 space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate(undefined, { onSuccess: close });
          }}
        >
          <p className="text-ink-soft">
            {event.seats_available} of {event.capacity} seats are left now. New seats go on sale straight away.
          </p>
          <Stepper label="Seats to add" noun="seats" min={1} max={100000} value={seats} onChange={setSeats} size="lg" />
          {add.isError && (
            <p role="alert" className="text-sm font-medium text-bad">
              {add.error.message}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-3">
            <Button type="button" variant="quiet" onClick={close}>
              Not now
            </Button>
            <Button type="submit" busy={add.isPending}>
              Add {count} {count === 1 ? "seat" : "seats"}
            </Button>
          </div>
        </form>
  );
}

function ConfirmDelete({ event, onClose }: { event: EventItem; onClose(): void }) {
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => api.remove(event.id),
    onSuccess: () => {
      toast.success(`${event.name} was deleted. Its bookings were cancelled.`);
      void queryClient.invalidateQueries({ queryKey: ["boxoffice"] });
      void queryClient.invalidateQueries({ queryKey: ["programme"] });
    },
  });
  return (
    <Modal title={`Delete ${event.name}?`} role="alertdialog" onClose={onClose}>
      <DeleteBody remove={remove} />
    </Modal>
  );
}

function DeleteBody({ remove }: { remove: ReturnType<typeof useMutation<void, Error, void>> }) {
  const close = useCloseModal();
  return (
        <div className="mt-4 space-y-5">
          <p className="text-ink-soft">
            It disappears from the programme, and every confirmed booking for it is cancelled. Guests keep a record in My tickets.
          </p>
          {remove.isError && (
            <p role="alert" className="text-sm font-medium text-bad">
              {remove.error.message}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="quiet" onClick={close}>
              Keep it
            </Button>
            <Button variant="danger" busy={remove.isPending} onClick={() => remove.mutate(undefined, { onSuccess: close })}>
              Delete event
            </Button>
          </div>
        </div>
  );
}

const iconButton =
  "grid size-11 cursor-pointer place-items-center rounded-full text-ink-soft transition-colors hover:bg-paper hover:text-ink disabled:cursor-not-allowed disabled:opacity-35";

export function BoxOfficePage() {
  const events = useQuery({ queryKey: ["boxoffice"], queryFn: api.everything });
  const [editor, setEditor] = useState<Editor>({ kind: "closed" });
  const [seatsFor, setSeatsFor] = useState<EventItem | null>(null);
  const [deleting, setDeleting] = useState<EventItem | null>(null);
  const now = useNowUntilNext((events.data ?? []).map((e) => new Date(e.starts_at).getTime())).getTime();

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="wide text-5xl font-extrabold sm:text-6xl">Box office</h1>
          <p className="mt-3 text-lg text-ink-soft">Schedule events, keep details right, and open more seats.</p>
        </div>
        <Button onClick={() => setEditor({ kind: "new" })}>
          <PlusIcon weight="bold" className="size-5" aria-hidden />
          New event
        </Button>
      </div>

      <div className={clsx("mt-10 grid items-start gap-8", editor.kind !== "closed" && "xl:grid-cols-[minmax(0,1fr)_30rem]")}>
        <div className="min-w-0 overflow-x-auto rounded-3xl bg-card ring-1 ring-rule">
          {events.isPending ? (
            <div className="p-6">
              <LoadingRows />
            </div>
          ) : events.isError ? (
            <div className="p-6">
              <ErrorPanel error={events.error} onRetry={() => events.refetch()} />
            </div>
          ) : events.data.length === 0 ? (
            <p className="px-6 py-14 text-center text-ink-soft">No events yet. Use New event to schedule the first one.</p>
          ) : (
            <table className="w-full min-w-[46rem] text-left">
              <caption className="sr-only">All events, including past ones</caption>
              <thead className="border-b border-rule text-sm text-ink-soft">
                <tr>
                  <th scope="col" className="py-4 pr-4 pl-6 font-medium">Event</th>
                  <th scope="col" className="px-4 font-medium">When</th>
                  <th scope="col" className="px-4 font-medium">Price</th>
                  <th scope="col" className="px-4 font-medium">Seats left</th>
                  <th scope="col" className="px-4 font-medium"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {events.data.map((event) => {
                  const past = new Date(event.starts_at).getTime() <= now;
                  const line = LINES[event.category];
                  return (
                    <tr key={event.id} className="border-b border-rule last:border-0">
                      <td className="py-4 pr-4 pl-6">
                        <div className="flex items-start gap-3">
                          <span aria-hidden className="mt-1 h-10 w-1.5 shrink-0 rounded-full" style={{ background: line.line }} />
                          <div>
                            <p className="font-semibold">{event.name}</p>
                            <p className="text-sm text-ink-soft">
                              <span className="tabular font-medium text-ink">{event.code}</span> {line.label}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 text-sm whitespace-nowrap">
                        {formatDay(event.starts_at)}
                        <br />
                        <span className="text-ink-soft">{past ? "Started" : formatTime(event.starts_at)}</span>
                      </td>
                      <td className="tabular px-4">{formatRupees(event.price)}</td>
                      <td className="tabular px-4 whitespace-nowrap">
                        <span className={clsx(event.seats_available === 0 && "font-semibold text-bad")}>
                          {event.seats_available} of {event.capacity}
                        </span>
                      </td>
                      <td className="px-4">
                        <div className="flex justify-end gap-1">
                          <button type="button" className={iconButton} aria-label={`Edit ${event.name}`} onClick={() => setEditor({ kind: "edit", event })}>
                            <PencilSimpleIcon className="size-5" aria-hidden />
                          </button>
                          <button type="button" className={iconButton} aria-label={`Add seats to ${event.name}`} disabled={past} onClick={() => setSeatsFor(event)}>
                            <ArmchairIcon className="size-5" aria-hidden />
                          </button>
                          <button type="button" className={clsx(iconButton, "hover:text-bad")} aria-label={`Delete ${event.name}`} onClick={() => setDeleting(event)}>
                            <TrashIcon className="size-5" aria-hidden />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {editor.kind !== "closed" && (
          <aside className="rounded-3xl bg-card p-6 ring-2 ring-night sm:p-7 xl:sticky xl:top-8">
            <EventForm
              key={editor.kind === "edit" ? editor.event.id : "new"}
              event={editor.kind === "edit" ? editor.event : undefined}
              onDone={() => setEditor({ kind: "closed" })}
            />
          </aside>
        )}
      </div>

      {seatsFor && <AddSeats event={seatsFor} onClose={() => setSeatsFor(null)} />}
      {deleting && <ConfirmDelete event={deleting} onClose={() => setDeleting(null)} />}
    </div>
  );
}
