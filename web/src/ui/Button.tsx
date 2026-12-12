import clsx from "clsx";
import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "quiet" | "danger" | "moon";

const styles: Record<Variant, string> = {
  primary: "bg-night text-moon enabled:hover:bg-night-raised",
  quiet: "border-2 border-ink/15 bg-card text-ink enabled:hover:border-ink",
  danger: "bg-bad text-white enabled:hover:brightness-110",
  moon: "bg-moon text-night enabled:hover:bg-white",
};

export function Button({
  variant = "primary",
  busy = false,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean }) {
  return (
    <button
      className={clsx(
        "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full px-5 font-semibold transition-[background-color,border-color,filter] duration-150",
        "disabled:cursor-not-allowed disabled:opacity-50",
        styles[variant],
        className,
      )}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {children}
    </button>
  );
}
