import clsx from "clsx";
import type { ButtonHTMLAttributes } from "react";

import { buttonBase, buttonStyles, type Variant } from "./buttonStyles";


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
      className={clsx(buttonBase, buttonStyles[variant], className)}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {children}
    </button>
  );
}
