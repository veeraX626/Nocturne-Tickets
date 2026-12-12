import clsx from "clsx";

/** Nocturne's mark: a crescent moon caught in a spotlight beam. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={clsx("size-8", className)} aria-hidden>
      <path d="M16 2 L29 30 H3 Z" fill="url(#beam)" opacity="0.9" />
      <circle cx="16" cy="12" r="7.5" fill="var(--color-cream)" />
      <circle cx="19.5" cy="9.5" r="6.2" fill="var(--color-velvet)" />
      <defs>
        <linearGradient id="beam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--color-footlight)" stopOpacity="0.95" />
          <stop offset="1" stopColor="var(--color-footlight)" stopOpacity="0" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={clsx("flex items-center gap-2.5", className)}>
      <Mark />
      <span className="display text-2xl leading-none">Nocturne</span>
    </span>
  );
}
