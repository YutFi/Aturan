"use client";

import { useFormStatus } from "react-dom";
import type { ButtonHTMLAttributes, ReactNode } from "react";

const styles = {
  primary: "bg-accent text-accent-ink shadow-sm hover:bg-accent-strong",
  secondary: "border border-border bg-surface-2 text-text hover:border-accent/60",
  ghost: "text-muted hover:text-text",
} as const;

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof styles;
  pendingLabel?: ReactNode;
};

/** Submit button that disables itself and shows a pending label while its form submits. */
export function SubmitButton({ variant = "primary", pendingLabel, children, className = "", ...rest }: Props) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending || rest.disabled}
      aria-busy={pending || undefined}
      className={`inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl px-5 font-semibold press disabled:cursor-not-allowed disabled:opacity-60 ${styles[variant]} ${className}`}
      {...rest}
    >
      {pending ? (pendingLabel ?? "Please wait…") : children}
    </button>
  );
}
