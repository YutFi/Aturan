import type { CSSProperties, ReactNode } from "react";

export function SummaryCard({ label, value, sub, tone, index = 0, hero = false }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "good" | "bad"; index?: number; hero?: boolean }) {
  return (
    <div
      className={`card anim-rise p-4 ${hero ? "glass-blur col-span-2 sm:col-span-2" : ""}`}
      style={{ "--i": index } as CSSProperties}
    >
      <div className="text-xs font-medium uppercase tracking-wide text-muted">{label}</div>
      <div className={`money mt-1.5 truncate font-semibold ${hero ? "text-4xl" : "text-2xl"}`}>{value}</div>
      {sub && <div className={`mt-1 truncate text-xs ${tone === "bad" ? "text-warning" : tone === "good" ? "text-good" : "text-muted"}`}>{sub}</div>}
    </div>
  );
}
