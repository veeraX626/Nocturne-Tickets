import { ArmchairIcon, PencilSimpleIcon, PlusIcon, TicketIcon, TrashIcon } from "@phosphor-icons/react";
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
import { CoverImage } from "@/ui/CoverImage";
import { Modal } from "@/ui/Modal";
import { Sheet } from "@/ui/Sheet";
import { useCloseModal } from "@/ui/modalContext";
import { ErrorPanel, LoadingRows } from "@/ui/States";
import { Stepper } from "@/ui/Stepper";
import { tabId } from "@/ui/tabId";
import { Tabs } from "@/ui/Tabs";

import { BookingsPanel } from "./BookingsPanel";
import { DoorPanel } from "./DoorPanel";
import { EmailsPanel } from "./EmailsPanel";
import { NO_FILTERS, type BookingFilters } from "./bookingFilters";
import { EventForm } from "./EventForm";

type View = "events" | "bookings" | "door" | "emails";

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
      className="mt-5 space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        add.mutate(undefined, { onSuccess: close });
      }}
    >
      <p className="text-haze">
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
    <div className="mt-4 space-y-6">
      <p className="text-haze">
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

/** Headline figures for the house: what's coming, what's sold, what's left. */
function Figures({ events, now }: { events: EventItem[]; now: number }) {
  // A real count from the server: one row is enough to read the total.
  const confirmed = useQuery({
    queryKey: ["boxoffice-bookings", "confirmed-count"],
    queryFn: () => api.bookingOverview(new URLSearchParams({ status: "confirmed", limit: "1" })),
  });
  const upcoming = events.filter((e) => new Date(e.starts_at).getTime() > now);
  const sold = upcoming.reduce((sum, e) => sum + (e.capacity - e.seats_available), 0);
  const onSale = upcoming.reduce((sum, e) => sum + e.seats_available, 0);
  const soldOut = upcoming.filter((e) => e.seats_available === 0).length;
  const figures: [string, string][] = [
    ["Upcoming events", String(upcoming.length)],
    ["Seats sold", sold.toLocaleString("en-IN")],
    ["Seats on sale", onSale.toLocaleString("en-IN")],
    ["Sold out", String(soldOut)],
    ["Confirmed bookings", confirmed.data ? confirmed.data.total.toLocaleString("en-IN") : "–"],
  ];
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-3xl bg-seam ring-1 ring-seam sm:grid-cols-3 lg:grid-cols-5">
      {figures.map(([label, value]) => (
        <div key={label} className="bg-stalls px-6 py-5">
          <dt className="text-sm text-haze">{label}</dt>
          <dd className="display tabular mt-1 text-5xl">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const iconButton =
  "press grid size-11 cursor-pointer place-items-center rounded-full text-haze hover:bg-box hover:text-cream disabled:cursor-not-allowed disabled:opacity-30";

export function BoxOfficePage() {
  const events = useQuery({ queryKey: ["boxoffice"], queryFn: api.everything });
  const [editor, setEditor] = useState<Editor>({ kind: "closed" });
  const [seatsFor, setSeatsFor] = useState<EventItem | null>(null);
  const [deleting, setDeleting] = useState<EventItem | null>(null);
  const [view, setView] = useState<View>("events");
  const [bookingFilters, setBookingFilters] = useState<BookingFilters>(NO_FILTERS);
  const showBookingsFor = (event: EventItem) => {
    setBookingFilters({ ...NO_FILTERS, eventId: String(event.id) });
    setView("bookings");
  };
  const now = useNowUntilNext((events.data ?? []).map((e) => new Date(e.starts_at).getTime())).getTime();

  return (
    <div className="page pt-28 sm:pt-32">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="display text-5xl sm:text-7xl">Box office</h1>
          <p className="mt-3 text-lg text-haze">Schedule events, open more seats, and see who has booked.</p>
        </div>
        <Button onClick={() => setEditor({ kind: "new" })} className="px-6">
          <PlusIcon weight="bold" className="size-5" aria-hidden />
          New event
        </Button>
      </div>

      {events.data && events.data.length > 0 && (
        <div className="mt-10">
          <Figures events={events.data} now={now} />
        </div>
      )}

      <div className="mt-10">
        <Tabs<View>
          label="Box office views"
          idBase="boxoffice"
          panelId="boxoffice-panel"
          value={view}
          onChange={setView}
          options={[
            { value: "events", label: "Events" },
            { value: "bookings", label: "Bookings" },
            { value: "door", label: "Door check-in" },
            { value: "emails", label: "Emails" },
          ]}
        />
      </div>

      <div id="boxoffice-panel" role="tabpanel" aria-labelledby={tabId("boxoffice", view)} className="mt-6">
        {view === "bookings" ? (
          <BookingsPanel events={events.data ?? []} filters={bookingFilters} onFilters={setBookingFilters} />
        ) : view === "door" ? (
          <DoorPanel />
        ) : view === "emails" ? (
          <EmailsPanel />
        ) : (
          <div className="relative min-w-0 overflow-x-auto rounded-3xl bg-stalls ring-1 ring-seam">
            {events.isPending ? (
              <div className="p-6">
                <LoadingRows />
              </div>
            ) : events.isError ? (
              <div className="p-6">
                <ErrorPanel error={events.error} onRetry={() => events.refetch()} />
              </div>
            ) : events.data.length === 0 ? (
              <p className="px-6 py-14 text-center text-haze">No events yet. Use New event to schedule the first one.</p>
            ) : (
              <table className="w-full min-w-[52rem] text-left">
                <caption className="sr-only">All events, including past ones</caption>
                <thead className="border-b border-seam text-sm text-haze">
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
                    const sold = event.capacity > 0 ? 1 - event.seats_available / event.capacity : 1;
                    return (
                      <tr key={event.id} className={clsx("border-b border-seam transition-colors last:border-0 hover:bg-box/50", past && "text-cream/55")}>
                        <td className="py-3 pr-4 pl-6">
                          <div className="flex items-center gap-4">
                            <div className="photo-frame h-12 w-18 shrink-0 rounded-lg bg-box">
                              <CoverImage event={event} sizes="72px" className={clsx(past && "grayscale")} />
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold">{event.name}</p>
                              <p className="flex items-center gap-2 text-sm text-haze">
                                <span className="tabular font-medium text-cream/85">{event.code}</span>
                                <span aria-hidden className="size-1.5 rounded-full" style={{ background: line.colour }} />
                                {line.label}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 text-sm whitespace-nowrap">
                          {formatDay(event.starts_at)}
                          <br />
                          <span className="text-haze">{past ? "Started" : formatTime(event.starts_at)}</span>
                        </td>
                        <td className="tabular px-4">{formatRupees(event.price)}</td>
                        <td className="px-4 whitespace-nowrap">
                          <span className={clsx("tabular", event.seats_available === 0 && "font-semibold text-bad")}>
                            {event.seats_available} of {event.capacity}
                          </span>
                          <div aria-hidden className="mt-1.5 h-1 w-28 overflow-hidden rounded-full bg-cream/10">
                            <div
                              className={clsx("h-full rounded-full", event.seats_available === 0 ? "bg-bad" : "bg-footlight")}
                              style={{ width: `${Math.max(2, Math.round(sold * 100))}%` }}
                            />
                          </div>
                        </td>
                        <td className="px-4">
                          <div className="flex justify-end gap-1">
                            <button type="button" className={iconButton} aria-label={`Edit ${event.name}`} onClick={() => setEditor({ kind: "edit", event })}>
                              <PencilSimpleIcon className="size-5" aria-hidden />
                            </button>
                            <button type="button" className={iconButton} aria-label={`Bookings for ${event.name}`} onClick={() => showBookingsFor(event)}>
                              <TicketIcon className="size-5" aria-hidden />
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
        )}
      </div>

      {editor.kind !== "closed" && (
        <Sheet
          key={editor.kind === "edit" ? editor.event.id : "new"}
          title={editor.kind === "edit" ? `Edit ${editor.event.name}` : "New event"}
          onClose={() => setEditor({ kind: "closed" })}
        >
          <EventForm event={editor.kind === "edit" ? editor.event : undefined} />
        </Sheet>
      )}
      {seatsFor && <AddSeats event={seatsFor} onClose={() => setSeatsFor(null)} />}
      {deleting && <ConfirmDelete event={deleting} onClose={() => setDeleting(null)} />}
    </div>
  );
}
