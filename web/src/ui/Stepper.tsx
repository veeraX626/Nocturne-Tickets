import { MinusIcon, PlusIcon } from "@phosphor-icons/react";
import clsx from "clsx";
import { useId } from "react";

interface Props {
  label: string;
  /** Names for the buttons, e.g. "tickets" gives "Fewer tickets" / "More tickets". */
  noun: string;
  /** Override the button names when "Fewer …" / "More …" reads badly. */
  lessLabel?: string;
  moreLabel?: string;
  value: string;
  onChange(value: string): void;
  min?: number;
  max?: number;
  step?: number;
  /** Allow a blank value (used by optional filters). */
  optional?: boolean;
  prefix?: string;
  size?: "md" | "lg";
  tone?: "paper" | "night";
  hideLabel?: boolean;
  error?: string;
}

/**
 * A number with clear − and + buttons on either side. The field takes typing too
 * (inputMode numeric) but never shows browser spinner arrows.
 */
export function Stepper({
  label,
  noun,
  lessLabel,
  moreLabel,
  value,
  onChange,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
  step = 1,
  optional = false,
  prefix,
  size = "md",
  tone = "paper",
  hideLabel = false,
  error,
}: Props) {
  const id = useId();
  const current = value.trim() === "" ? null : Number(value);
  const valid = current !== null && Number.isFinite(current);

  const nudge = (direction: 1 | -1) => {
    const base = valid ? current : direction === 1 ? min - step : min;
    const next = Math.min(max, Math.max(min, Math.round((base + direction * step) * 100) / 100));
    onChange(String(next));
  };

  const canLower = valid && current > min;
  const canRaise = valid ? current < max : true;
  const big = size === "lg";

  const buttonClass = clsx(
    "grid shrink-0 place-items-center rounded-full border-2 transition-colors duration-150",
    "disabled:cursor-not-allowed disabled:opacity-35",
    big ? "size-14" : "size-11",
    tone === "night"
      ? "border-moon/40 text-moon enabled:hover:bg-moon enabled:hover:text-night"
      : "border-ink/15 bg-card text-ink enabled:hover:border-ink enabled:hover:bg-ink enabled:hover:text-paper",
  );

  return (
    <div>
      <label htmlFor={id} className={clsx("mb-1.5 block text-sm font-medium", hideLabel && "sr-only")}>
        {label}
      </label>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className={buttonClass}
          aria-label={lessLabel ?? `Fewer ${noun}`}
          aria-controls={id}
          disabled={!canLower}
          onClick={() => nudge(-1)}
        >
          <MinusIcon weight="bold" className={big ? "size-6" : "size-5"} aria-hidden />
        </button>
        <div className="relative">
          {prefix && (
            <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-ink-soft">
              {prefix}
            </span>
          )}
          <input
            id={id}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={value}
            placeholder={optional ? "any" : undefined}
            aria-invalid={error ? true : undefined}
            onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ""))}
            className={clsx(
              "tabular rounded-xl border-2 text-center font-semibold outline-none transition-colors",
              big ? "wide h-14 w-24 text-3xl" : "h-11 w-24 text-lg",
              prefix && "pl-6",
              tone === "night"
                ? "border-moon/30 bg-night-raised text-moon focus:border-moon"
                : "border-ink/15 bg-card focus:border-ink",
              error && "border-bad!",
            )}
          />
        </div>
        <button
          type="button"
          className={buttonClass}
          aria-label={moreLabel ?? `More ${noun}`}
          aria-controls={id}
          disabled={!canRaise}
          onClick={() => nudge(1)}
        >
          <PlusIcon weight="bold" className={big ? "size-6" : "size-5"} aria-hidden />
        </button>
      </div>
      {!optional && error && (
        <p role="alert" className="mt-1.5 text-sm text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
