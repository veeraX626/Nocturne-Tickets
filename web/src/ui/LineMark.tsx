/** The Nocturne mark: three night lines meeting at one station. */
export function LineMark({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <g fill="none" strokeWidth="6" strokeLinecap="round">
        <path d="M12 12v16c0 8 6 10 20 10" stroke="var(--color-concert)" />
        <path d="M52 12v16c0 8-6 10-20 10" stroke="var(--color-conference)" />
        <path d="M32 54V38" stroke="var(--color-sports)" />
      </g>
      <circle cx="32" cy="38" r="6.5" fill="var(--color-moon)" stroke="var(--color-night)" strokeWidth="3" />
    </svg>
  );
}
