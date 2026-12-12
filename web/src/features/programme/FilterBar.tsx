import { CaretDownIcon, MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import clsx from "clsx";
import { useState, type FormEvent } from "react";

import { LINES } from "@/lib/categories";
import { CATEGORIES, type Category } from "@/lib/types";
import { Stepper } from "@/ui/Stepper";

import { EMPTY_FILTERS, isEmpty, type Filters } from "./filters";

interface Props {
  applied: Filters;
  onApply(filters: Filters): void;
}

const inline =
  "h-11 rounded-xl border-2 border-ink/15 bg-card px-3 text-base outline-none transition-colors focus:border-ink";

/**
 * Search reads as a sentence: pick lines, then "at [venue] between [date] and
 * [date], up to ₹[price]". Lines apply at once; the rest on "Search".
 */
export function FilterBar({ applied, onApply }: Props) {
  const [draft, setDraft] = useState(applied);
  // On phones the sentence folds away unless one of its filters is in use.
  const [unfolded, setUnfolded] = useState(Boolean(applied.venue || applied.from || applied.to || applied.maxPrice));
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const toggle = (category: Category) => {
    const categories = draft.categories.includes(category)
      ? draft.categories.filter((c) => c !== category)
      : [...draft.categories, category];
    const next = { ...draft, categories };
    setDraft(next);
    onApply(next);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onApply(draft);
  };

  return (
    <form onSubmit={submit} role="search" aria-label="Find events" className="mt-8 rounded-3xl bg-card p-5 shadow-[0_1px_0_var(--color-rule)] ring-1 ring-rule sm:p-7">
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-ink-soft" aria-hidden />
          <label htmlFor="search-text" className="sr-only">
            Search events
          </label>
          <input
            id="search-text"
            type="search"
            value={draft.text}
            onChange={(e) => set("text", e.target.value)}
            placeholder="Event, venue or code"
            className={clsx(inline, "h-12 w-full pl-11 text-lg")}
          />
        </div>
        <button type="submit" className="min-h-12 cursor-pointer rounded-full bg-night px-6 font-semibold text-moon hover:bg-night-raised">
          Search
        </button>
      </div>

      <fieldset className="mt-5">
        <legend className="mb-2 text-sm font-medium text-ink-soft">Lines</legend>
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
          {CATEGORIES.map((category) => {
            const on = draft.categories.includes(category);
            const line = LINES[category];
            return (
              <button
                key={category}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(category)}
                className={clsx(
                  "inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2.5 rounded-xl border-2 py-1 pr-4 pl-2 text-sm font-semibold transition-colors",
                  on ? "text-white" : "border-ink/10 bg-paper text-ink hover:border-ink/30",
                )}
                style={on ? { background: line.ink, borderColor: line.ink } : undefined}
              >
                <span aria-hidden className="h-6 w-1.5 rounded-full" style={{ background: on ? "white" : line.line }} />
                {line.label}
              </button>
            );
          })}
        </div>
      </fieldset>

      <button
        type="button"
        aria-expanded={unfolded}
        aria-controls="search-sentence"
        onClick={() => setUnfolded((u) => !u)}
        className="mt-4 inline-flex min-h-11 cursor-pointer items-center gap-2 font-semibold sm:hidden"
      >
        Venue, dates and price
        <CaretDownIcon className={clsx("size-4 transition-transform", unfolded && "rotate-180")} aria-hidden />
      </button>
      <div
        id="search-sentence"
        className={clsx("mt-6 flex-wrap items-end gap-x-3 gap-y-4 text-lg leading-[2.75rem] sm:flex", unfolded ? "flex" : "hidden")}
      >
        <span className="text-ink-soft">At</span>
        <label className="sr-only" htmlFor="search-venue">
          Venue
        </label>
        <input id="search-venue" value={draft.venue} onChange={(e) => set("venue", e.target.value)} placeholder="any venue" className={clsx(inline, "w-48")} />
        <span className="text-ink-soft">between</span>
        <label className="sr-only" htmlFor="search-from">
          From date
        </label>
        <input id="search-from" type="date" value={draft.from} onChange={(e) => set("from", e.target.value)} className={inline} />
        <span className="text-ink-soft">and</span>
        <label className="sr-only" htmlFor="search-to">
          To date
        </label>
        <input id="search-to" type="date" value={draft.to} min={draft.from || undefined} onChange={(e) => set("to", e.target.value)} className={inline} />
        <span className="text-ink-soft">up to</span>
        <Stepper
          label="Highest price"
          noun="highest price"
          lessLabel="Lower the highest price"
          moreLabel="Raise the highest price"
          hideLabel
          optional
          prefix="₹"
          step={250}
          min={0}
          value={draft.maxPrice}
          onChange={(v) => set("maxPrice", v)}
        />
      </div>

      {!isEmpty(applied) && (
        <button
          type="button"
          onClick={() => onApply(EMPTY_FILTERS)}
          className="mt-5 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-2 font-semibold text-ink underline decoration-2 underline-offset-4"
        >
          <XIcon className="size-4" aria-hidden />
          Clear filters
        </button>
      )}
    </form>
  );
}
