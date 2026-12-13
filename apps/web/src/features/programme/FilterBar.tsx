import { FadersHorizontalIcon, MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import clsx from "clsx";
import { useState, type FormEvent } from "react";

import { LINES } from "@/lib/categories";
import { CATEGORIES, type Category } from "@/lib/types";
import { buttonBase, buttonStyles } from "@/ui/buttonStyles";
import { Stepper } from "@/ui/Stepper";

import { EMPTY_FILTERS, isEmpty, type Filters } from "./filters";

interface Props {
  applied: Filters;
  onApply(filters: Filters): void;
}

const inline =
  "h-11 rounded-xl border border-seam bg-velvet/60 px-3 text-base text-cream outline-none transition-colors placeholder:text-haze/60 hover:border-haze/50 focus:border-footlight";

/**
 * The search deck. Type anything, tap categories (they apply at once), and
 * open the sentence for the rest: "at [venue] between [date] and [date], up
 * to ₹[price]".
 */
export function FilterBar({ applied, onApply }: Props) {
  const [draft, setDraft] = useState(applied);
  const narrowed = Boolean(applied.venue || applied.from || applied.to || applied.maxPrice);
  const [unfolded, setUnfolded] = useState(narrowed);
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
    <form onSubmit={submit} role="search" aria-label="Find events" className="rounded-3xl border border-cream/10 bg-stalls/80 p-3 backdrop-blur-xl sm:p-4">
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-haze" aria-hidden />
          <label htmlFor="search-text" className="sr-only">
            Search events
          </label>
          <input
            id="search-text"
            type="search"
            value={draft.text}
            onChange={(e) => set("text", e.target.value)}
            placeholder="Search by event, venue or code"
            className={clsx(inline, "h-13 w-full rounded-2xl pl-12 text-lg")}
          />
        </div>
        <button
          type="button"
          aria-expanded={unfolded}
          aria-controls="search-sentence"
          onClick={() => setUnfolded((u) => !u)}
          className={clsx(buttonBase, buttonStyles.quiet, "h-13 rounded-2xl px-4", unfolded && "border-cream/50")}
        >
          <FadersHorizontalIcon className="size-5" aria-hidden />
          <span className="hidden sm:inline">Venue, dates and price</span>
          <span className="sr-only sm:hidden">Venue, dates and price</span>
        </button>
        <button type="submit" className={clsx(buttonBase, buttonStyles.primary, "h-13 rounded-2xl px-6")}>
          Search
        </button>
      </div>

      <fieldset className="mt-3 min-w-0">
        <legend className="sr-only">Categories</legend>
        <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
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
                  "press inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2.5 rounded-full border px-4 text-sm font-medium",
                  on ? "border-transparent text-velvet" : "border-seam bg-velvet/40 text-cream/90 hover:border-cream/40",
                )}
                style={on ? { background: line.colour } : undefined}
              >
                <span aria-hidden className="size-2 rounded-full" style={{ background: on ? "var(--color-velvet)" : line.colour }} />
                {line.label}
              </button>
            );
          })}
          {!isEmpty(applied) && (
            <button
              type="button"
              onClick={() => onApply(EMPTY_FILTERS)}
              className="press inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full px-3 text-sm font-medium text-footlight hover:text-footlight-hot"
            >
              <XIcon className="size-4" aria-hidden />
              Clear filters
            </button>
          )}
        </div>
      </fieldset>

      <div
        id="search-sentence"
        className={clsx(
          "mt-3 flex-wrap items-center gap-x-3 gap-y-3 rounded-2xl border border-seam bg-velvet/40 px-4 py-4 text-lg",
          unfolded ? "flex" : "hidden",
        )}
      >
        <span className="text-haze">At</span>
        <label className="sr-only" htmlFor="search-venue">
          Venue
        </label>
        <input id="search-venue" value={draft.venue} onChange={(e) => set("venue", e.target.value)} placeholder="any venue" className={clsx(inline, "w-48")} />
        <span className="text-haze">between</span>
        <label className="sr-only" htmlFor="search-from">
          From date
        </label>
        <input id="search-from" type="date" value={draft.from} onChange={(e) => set("from", e.target.value)} className={inline} />
        <span className="text-haze">and</span>
        <label className="sr-only" htmlFor="search-to">
          To date
        </label>
        <input id="search-to" type="date" value={draft.to} min={draft.from || undefined} onChange={(e) => set("to", e.target.value)} className={inline} />
        <span className="text-haze">up to</span>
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
    </form>
  );
}
