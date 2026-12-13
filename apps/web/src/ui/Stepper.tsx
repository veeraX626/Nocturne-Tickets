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
    "press grid shrink-0 cursor-pointer place-items-center rounded-full border border-seam bg-stalls text-cream",
    "enabled:hover:border-footlight enabled:hover:text-footlight disabled:cursor-not-allowed disabled:opacity-30",
    big ? "size-14" : "size-11",
  );

  return (
    <div>
      <label htmlFor={id} className={clsx("mb-2 block text-sm font-medium text-cream/90", hideLabel && "sr-only")}>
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
            <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-haze">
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
              "tabular rounded-xl border border-seam bg-velvet/60 text-center font-semibold text-cream outline-none transition-colors placeholder:text-haze/60 focus:border-footlight",
              big ? "h-14 w-24 text-3xl" : "h-11 w-24 text-lg",
              prefix && "pl-6",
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
        <p role="alert" className="mt-2 text-sm text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
