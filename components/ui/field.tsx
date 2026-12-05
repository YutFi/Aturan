import type { InputHTMLAttributes } from "react";
import { PasswordInput } from "./password-input";

/** Shared look for plain inputs and selects. */
export const inputClass =
  "block h-12 w-full rounded-xl border border-border bg-surface-2 px-4 text-text focus:border-accent focus:outline-none aria-[invalid]:border-danger";

const fieldInputClass =
  "block h-12 w-full rounded-xl border border-border bg-surface-2 px-4 text-text placeholder:text-muted/70 focus:border-accent focus:outline-none aria-[invalid]:border-danger";

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  name: string;
  error?: string;
  hint?: string;
};

export function Field({ label, name, error, hint, id, ...input }: FieldProps) {
  const inputId = id ?? `field-${name}`;
  const describedBy = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined;
  return (
    <div className="space-y-1.5">
      <label htmlFor={inputId} className="block text-sm font-medium text-text">
        {label}
      </label>
      {input.type === "password" ? (
        <PasswordInput
          id={inputId}
          name={name}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={fieldInputClass}
          {...input}
        />
      ) : (
        <input
          id={inputId}
          name={name}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={fieldInputClass}
          {...input}
        />
      )}
      {error ? (
        <p id={`${inputId}-error`} className="text-sm text-danger">{error}</p>
      ) : hint ? (
        <p id={`${inputId}-hint`} className="text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
}
