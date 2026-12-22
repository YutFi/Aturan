"use client";

import { useId } from "react";
import { inputClass } from "@/components/ui/field";

/** A ringgit amount box: number keypad on phones, digits and one dot only, label and hint above and below. */
export function MoneyInput({ label, hint, value, onChange, prefix = "RM", suffix, placeholder = "0" }: { label: string; hint?: string; value: string; onChange: (v: string) => void; prefix?: string; suffix?: string; placeholder?: string }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      <div className="relative">
        {prefix && <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-sm text-muted">{prefix}</span>}
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(cleanNumber(e.target.value))}
          aria-describedby={hint ? `${id}-hint` : undefined}
          className={`${inputClass} money ${prefix ? "pl-12" : ""} ${suffix ? "pr-24" : ""}`}
        />
        {suffix && <span aria-hidden="true" className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-sm text-muted">{suffix}</span>}
      </div>
      {hint && <p id={`${id}-hint`} className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

/** Keeps digits and at most one dot, so "1,200.5" typed or pasted becomes "1200.5". */
export function cleanNumber(raw: string): string {
  const kept = raw.replace(/[^\d.]/g, "");
  const [whole, ...rest] = kept.split(".");
  return rest.length ? `${whole}.${rest.join("").slice(0, 2)}` : whole;
}

export const toNumber = (s: string | undefined): number => {
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
};
