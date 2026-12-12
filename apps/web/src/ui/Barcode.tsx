import clsx from "clsx";

/**
 * A barcode drawn from the booking reference, so each ticket's code looks its
 * own. Decorative: the reference printed beside it is what the door checks.
 */
export function Barcode({ value, className }: { value: string; className?: string }) {
  const bars: { x: number; w: number }[] = [];
  let x = 0;
  for (const ch of `*${value}*`) {
    const code = ch.charCodeAt(0);
    for (let bit = 0; bit < 6; bit++) {
      const w = (code >> bit) & 1 ? 2 : 1;
      if (bit % 2 === 0) bars.push({ x, w });
      x += w + 1;
    }
  }
  return (
    <svg viewBox={`0 0 ${x} 40`} preserveAspectRatio="none" className={clsx("h-12 w-full", className)} aria-hidden>
      {bars.map((b, i) => (
        <rect key={i} x={b.x} y="0" width={b.w} height="40" fill="currentColor" />
      ))}
    </svg>
  );
}
