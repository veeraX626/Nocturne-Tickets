import clsx from "clsx";

import { LINES } from "@/lib/categories";
import type { Category } from "@/lib/types";

/** The category's dot and name, on dark glass so it reads over any photograph. */
export function CategoryChip({ category, className }: { category: Category; className?: string }) {
  const line = LINES[category];
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-2 rounded-full bg-velvet/70 px-3 py-1 text-sm font-medium text-cream ring-1 ring-cream/10 backdrop-blur-md",
        className,
      )}
    >
      <span aria-hidden className="size-2 rounded-full" style={{ background: line.colour, boxShadow: `0 0 10px ${line.colour}` }} />
      {line.label}
    </span>
  );
}
