import clsx from "clsx";

/**
 * The tear line of a ticket: a dashed seam with a half-circle notch at each
 * end. The notches are painted in the colour behind the ticket (``behind``),
 * and the ticket's own overflow-hidden turns them into bites out of its edge.
 */
export function Perforation({ vertical = false, behind, className }: { vertical?: boolean; behind: string; className?: string }) {
  return (
    <div aria-hidden className={clsx("relative shrink-0", vertical ? "w-6 self-stretch" : "h-6 w-full", className)}>
      <span className={clsx("absolute", vertical ? "inset-y-4 left-1/2 w-0.5 -translate-x-1/2 ticket-seam" : "inset-x-5 top-1/2 h-0.5 -translate-y-1/2 ticket-seam-h")} />
      <span
        className={clsx("absolute size-6 rounded-full", vertical ? "-top-3 left-0" : "top-0 -left-3")}
        style={{ background: behind }}
      />
      <span
        className={clsx("absolute size-6 rounded-full", vertical ? "-bottom-3 left-0" : "top-0 -right-3")}
        style={{ background: behind }}
      />
    </div>
  );
}
