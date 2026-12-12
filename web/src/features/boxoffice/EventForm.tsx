import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { api } from "@/lib/api";
import { LINES } from "@/lib/categories";
import { fromLocalInput, toLocalInput } from "@/lib/dates";
import { ProblemError } from "@/lib/http";
import { CATEGORIES, type Category, type EventDraft, type EventItem } from "@/lib/types";
import { Button } from "@/ui/Button";
import { SelectField, TextField } from "@/ui/Field";
import { useCloseModal } from "@/ui/modalContext";
import { Stepper } from "@/ui/Stepper";

interface Values {
  code: string;
  name: string;
  venue: string;
  category: Category;
  startsAt: string;
  price: string;
  seats: string;
  description: string;
}

function initial(event?: EventItem): Values {
  return event
    ? {
        code: event.code,
        name: event.name,
        venue: event.venue,
        category: event.category,
        startsAt: toLocalInput(event.starts_at),
        price: String(event.price),
        seats: String(event.seats_available),
        description: event.description,
      }
    : { code: "", name: "", venue: "", category: "concert", startsAt: "", price: "500", seats: "100", description: "" };
}

/** Maps API field names onto this form's fields. */
const FIELD_OF: Record<string, keyof Values> = {
  code: "code",
  name: "name",
  venue: "venue",
  category: "category",
  starts_at: "startsAt",
  price: "price",
  seats_available: "seats",
  description: "description",
};

/** Create or edit an event. Lives inside a <Sheet>, which it closes when done. */
export function EventForm({ event }: { event?: EventItem }) {
  const queryClient = useQueryClient();
  const onDone = useCloseModal();
  const [values, setValues] = useState(() => initial(event));
  const [localError, setLocalError] = useState<Partial<Record<keyof Values, string>>>({});
  const set = <K extends keyof Values>(key: K, value: Values[K]) => setValues((v) => ({ ...v, [key]: value }));
  const title = event ? `Edit ${event.name}` : "New event";

  const save = useMutation({
    mutationFn: (draft: EventDraft) => (event ? api.update(event.id, draft) : api.schedule(draft)),
    onSuccess: (saved) => {
      toast.success(event ? `Saved ${saved.name}.` : `${saved.name} is on the programme.`);
      void queryClient.invalidateQueries({ queryKey: ["boxoffice"] });
      void queryClient.invalidateQueries({ queryKey: ["programme"] });
      onDone();
    },
  });

  const serverErrors: Partial<Record<keyof Values, string>> = {};
  let general: string | null = null;
  if (save.error instanceof ProblemError) {
    if (save.error.slug === "event-code-taken") serverErrors.code = save.error.message;
    for (const [field, message] of Object.entries(save.error.fieldErrors)) {
      const mine = FIELD_OF[field];
      if (mine) serverErrors[mine] = message;
    }
    if (Object.keys(serverErrors).length === 0) general = save.error.message;
  } else if (save.error) {
    general = save.error.message;
  }
  const errors = { ...serverErrors, ...localError };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!values.startsAt) {
      setLocalError({ startsAt: "Choose when the event starts." });
      return;
    }
    setLocalError({});
    save.mutate({
      code: values.code.trim(),
      name: values.name.trim(),
      venue: values.venue.trim(),
      category: values.category,
      description: values.description.trim(),
      starts_at: fromLocalInput(values.startsAt),
      price: Number(values.price || 0),
      seats_available: Number(values.seats || 0),
    });
  };

  return (
    <form aria-label={title} onSubmit={submit} noValidate className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-[10rem_1fr]">
        <TextField label="Code" value={values.code} onChange={(e) => set("code", e.target.value)} error={errors.code} hint="Letters, digits, dashes" />
        <TextField label="Name" value={values.name} onChange={(e) => set("name", e.target.value)} error={errors.name} />
      </div>
      <TextField label="Venue" value={values.venue} onChange={(e) => set("venue", e.target.value)} error={errors.venue} />
      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField label="Category" value={values.category} onChange={(e) => set("category", e.target.value as Category)} error={errors.category}>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {LINES[c].label}
            </option>
          ))}
        </SelectField>
        <TextField label="Date and time" type="datetime-local" value={values.startsAt} onChange={(e) => set("startsAt", e.target.value)} error={errors.startsAt} />
      </div>
      <div className="flex flex-wrap gap-x-8 gap-y-5">
        <Stepper
          label="Price (₹)"
          noun="price"
          lessLabel="Lower the price"
          moreLabel="Raise the price"
          step={50}
          min={0}
          value={values.price}
          onChange={(v) => set("price", v)}
          error={errors.price}
        />
        {event ? (
          <p className="max-w-[24ch] self-end text-sm text-ink-soft">
            {event.seats_available} of {event.capacity} seats left. Use Add seats to grow the room.
          </p>
        ) : (
          <Stepper label="Seats" noun="seats" step={10} min={0} value={values.seats} onChange={(v) => set("seats", v)} error={errors.seats} />
        )}
      </div>
      <div>
        <label htmlFor="event-description" className="mb-1.5 block text-sm font-medium">
          Description
        </label>
        <textarea
          id="event-description"
          rows={3}
          value={values.description}
          onChange={(e) => set("description", e.target.value)}
          className="w-full rounded-xl border-2 border-ink/15 bg-card px-3.5 py-2.5 outline-none focus:border-ink"
        />
      </div>
      {general && (
        <p role="alert" className="rounded-xl bg-bad/10 px-4 py-3 text-sm font-medium text-bad">
          {general}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" busy={save.isPending}>
          {event ? "Save changes" : "Schedule event"}
        </Button>
        <Button type="button" variant="quiet" onClick={onDone}>
          Discard
        </Button>
      </div>
    </form>
  );
}
