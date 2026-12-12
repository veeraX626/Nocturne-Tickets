import { CATEGORIES } from "@/lib/types";
import { LINES } from "@/lib/categories";

// Six lines enter from the edges and run into one station: every kind of night out, one place.
const ROUTES: Record<(typeof CATEGORIES)[number], string> = {
  concert: "M-10 60 H120 C170 60 190 90 190 140 V300",
  conference: "M410 40 H300 C250 40 230 70 230 120 V300",
  sports: "M-10 210 H90 C140 210 170 240 170 290 V300",
  theatre: "M410 190 H330 C280 190 250 220 250 270 V300",
  workshop: "M40 -10 V40 C40 120 120 150 200 150 C210 150 210 160 210 170 V300",
  festival: "M360 -10 V20 C360 90 300 110 260 130 C220 150 210 180 210 210 V300",
};

export function NightMap({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 420" className={className} role="img" aria-label="Six coloured lines, one per kind of event, meeting at a single station">
      <g fill="none" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round">
        {CATEGORIES.map((category, i) => (
          <path
            key={category}
            d={ROUTES[category]}
            stroke={LINES[category].line}
            className="draw-line"
            style={{ ["--length" as string]: 700, animationDelay: `${i * 110}ms` }}
          />
        ))}
        <path d="M170 300 H250 V340 C250 360 230 370 210 370 C190 370 170 360 170 340 Z" stroke="none" />
      </g>
      <rect x="160" y="292" width="100" height="40" rx="20" fill="var(--color-moon)" className="station-arrive" style={{ animationDelay: "900ms" }} />
      <circle cx="210" cy="312" r="9" fill="var(--color-night)" className="station-arrive" style={{ animationDelay: "1000ms" }} />
    </svg>
  );
}
