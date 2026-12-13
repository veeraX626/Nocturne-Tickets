import clsx from "clsx";
import { useRef, type KeyboardEvent } from "react";

import { tabId } from "./tabId";

export interface TabOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

const STEP: Record<string, (index: number, last: number) => number> = {
  ArrowRight: (index) => index + 1,
  ArrowLeft: (index) => index - 1,
  Home: () => 0,
  End: (_index, last) => last,
};

/**
 * A segmented row of tabs (WAI-ARIA tabs pattern): one selected, arrow keys
 * move between them, Home and End jump to the ends.
 */
export function Tabs<T extends string>({
  label,
  idBase,
  panelId,
  options,
  value,
  onChange,
}: {
  label: string;
  idBase: string;
  panelId: string;
  options: TabOption<T>[];
  value: T;
  onChange(value: T): void;
}) {
  const list = useRef<HTMLDivElement>(null);

  const move = (event: KeyboardEvent, index: number) => {
    const step = STEP[event.key];
    if (!step) return;
    event.preventDefault();
    const target = (step(index, options.length - 1) + options.length) % options.length;
    const option = options[target];
    if (!option) return;
    onChange(option.value);
    list.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[target]?.focus();
  };

  return (
    <div ref={list} role="tablist" aria-label={label} className="flex w-full gap-1 overflow-x-auto rounded-full bg-stalls p-1 ring-1 ring-seam sm:inline-flex sm:w-auto">
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            id={tabId(idBase, option.value)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => move(event, index)}
            className={clsx(
              "press flex min-h-11 flex-1 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full px-3 text-sm font-semibold transition-colors sm:flex-none sm:px-4",
              selected ? "bg-cream text-velvet" : "text-haze hover:bg-box hover:text-cream",
            )}
          >
            {option.label}{" "}
            {option.count !== undefined && (
              <span className={clsx("tabular rounded-full px-2 py-0.5 text-xs max-sm:sr-only", selected ? "bg-velvet/10" : "bg-box")}>{option.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
