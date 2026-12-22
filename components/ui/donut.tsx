import { formatMoney } from "@/lib/money";
import type { Slice } from "@/lib/stats";
import { colorFor } from "@/components/charts/colors";

/**
 * Ring chart of where the money went, with the biggest categories written out beside it.
 * Plain SVG, no state, nothing animated. Colour is never the only cue: every slice is named in the list.
 */
export function DonutShare({ slices, currency, centerLabel = "Spent", empty = "Nothing to show yet.", maxRows = 5 }: { slices: Slice[]; currency: string; centerLabel?: string; empty?: string; maxRows?: number }) {
  if (slices.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  const total = slices.reduce((s, x) => s + x.cents, 0);
  const shown = slices.slice(0, maxRows);
  const rest = slices.slice(maxRows);
  const rows = rest.length > 0
    ? [...shown, { label: `${rest.length} more`, cents: rest.reduce((s, x) => s + x.cents, 0), share: rest.reduce((s, x) => s + x.share, 0) }]
    : shown;

  // r chosen so the circumference is exactly 100 units: dash lengths are then percentages.
  const R = 15.9155;
  const gap = rows.length > 1 ? 0.8 : 0;
  // Where each slice starts, as a running percentage.
  const starts = rows.map((_, i) => rows.slice(0, i).reduce((sum, x) => sum + (x.cents / total) * 100, 0));
  return (
    <div className="flex items-center gap-4">
      <div className="relative size-36 shrink-0">
        <svg viewBox="0 0 42 42" role="img" aria-label={`Spending by category, ${formatMoney(total, currency)} in total`} className="size-full -rotate-90">
          <circle cx="21" cy="21" r={R} fill="none" stroke="var(--surface-2)" strokeWidth="5" />
          {rows.map((s, i) => {
            const dash = Math.max(0.4, (s.cents / total) * 100 - gap);
            return (
              <circle key={s.label} cx="21" cy="21" r={R} fill="none" stroke={i >= shown.length ? "#94a3b8" : colorFor(s.label, i)} strokeWidth="5" strokeDasharray={`${dash} ${100 - dash}`} strokeDashoffset={-starts[i]} />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[11px] text-muted">{centerLabel}</span>
          <span className="money max-w-[6.5rem] truncate text-[15px] font-bold">{formatMoney(total, currency)}</span>
        </div>
      </div>
      <ul className="min-w-0 flex-1 space-y-2.5">
        {rows.map((s, i) => (
          <li key={s.label} className="flex items-center gap-2 text-sm">
            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: i >= shown.length ? "#94a3b8" : colorFor(s.label, i) }} />
            <span className="min-w-0 flex-1 truncate">{s.label}</span>
            <span className="shrink-0 tabular-nums text-muted">{Math.round(s.share * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
