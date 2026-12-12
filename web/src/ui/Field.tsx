import clsx from "clsx";
import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";

export const control =
  "w-full rounded-xl border border-seam bg-velvet/60 px-4 py-3 text-base text-cream outline-none transition-colors placeholder:text-haze/60 hover:border-haze/50 focus:border-footlight focus:bg-velvet aria-[invalid=true]:border-bad";

interface Base {
  label: string;
  error?: string | undefined;
  hint?: ReactNode;
}

function Shell({ id, label, error, hint, children }: Base & { id: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-medium text-cream/90">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-2 text-sm text-bad">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-2 text-sm text-haze">{hint}</p>
      ) : null}
    </div>
  );
}

export function TextField({ label, error, hint, className, ...input }: Base & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <Shell id={id} label={label} error={error} hint={hint}>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={clsx(control, className)}
        {...input}
      />
    </Shell>
  );
}

export function SelectField({ label, error, hint, children, ...select }: Base & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <Shell id={id} label={label} error={error} hint={hint}>
      <select id={id} aria-invalid={error ? true : undefined} className={clsx(control, "appearance-auto")} {...select}>
        {children}
      </select>
    </Shell>
  );
}
