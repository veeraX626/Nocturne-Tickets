import clsx from "clsx";
import { EyeIcon, EyeSlashIcon } from "@phosphor-icons/react";
import { useId, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";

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

/** A password input with a button that shows what was typed, for checking a typo. */
export function PasswordField({ label, error, hint, className, ...input }: Base & Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <Shell id={id} label={label} error={error} hint={hint}>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={clsx(control, "pr-14", className)}
          {...input}
        />
        <button
          type="button"
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          aria-controls={id}
          onClick={() => setVisible((v) => !v)}
          className="press absolute inset-y-0 right-1 my-auto grid size-11 cursor-pointer place-items-center rounded-lg text-haze hover:text-cream"
        >
          {visible ? <EyeSlashIcon className="size-5" aria-hidden /> : <EyeIcon className="size-5" aria-hidden />}
        </button>
      </div>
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
