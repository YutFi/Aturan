import type { ReactNode } from "react";

export function SummaryCard({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1.5 truncate text-2xl font-semibold tabular-nums tracking-tight">{value}</div>
      {sub && <div className={`mt-1 truncate text-xs ${tone === "bad" ? "text-warning" : tone === "good" ? "text-accent-strong" : "text-muted"}`}>{sub}</div>}
    </div>
  );
}
