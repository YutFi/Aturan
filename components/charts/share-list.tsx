import { formatMoney } from "@/lib/money";
import type { Slice } from "@/lib/stats";
import { colorFor } from "./colors";

/** Ranked horizontal bars with the label, amount and share written out (colour is decoration, not the only cue). */
export function ShareList({ slices, currency, byCategory = false, empty = "Nothing to show yet." }: { slices: Slice[]; currency: string; byCategory?: boolean; empty?: string }) {
  if (slices.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="space-y-3">
      {slices.map((s, i) => {
        const pct = Math.round(s.share * 100);
        return (
          <li key={s.label}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate">{s.label}</span>
              <span className="shrink-0 tabular-nums text-muted">
                <span className="text-text">{formatMoney(s.cents, currency)}</span> · {pct}%
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2" role="presentation">
              <div className="h-full rounded-full" style={{ width: `${Math.max(2, pct)}%`, background: byCategory ? colorFor(s.label, i) : "var(--accent)" }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
