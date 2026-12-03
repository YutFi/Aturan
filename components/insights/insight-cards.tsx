import type { CSSProperties } from "react";
import { CircleAlert, Gauge, PartyPopper, Sparkles, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import { CategoryIcon } from "@/components/ui/category-icon";
import type { Insight, InsightKind, InsightTone } from "@/lib/insights";

const TONE: Record<InsightTone, { tile: string; ring: string; label: string }> = {
  bad: { tile: "bg-danger/15 text-danger", ring: "border-danger/35", label: "Needs attention" },
  warn: { tile: "bg-warning/15 text-warning", ring: "border-warning/35", label: "Heads up" },
  good: { tile: "bg-good/15 text-good", ring: "border-good/35", label: "Good news" },
  info: { tile: "bg-accent/15 text-accent-strong", ring: "border-border", label: "Did you know" },
};

const ICON: Partial<Record<InsightKind, LucideIcon>> = {
  "budget-over": CircleAlert,
  "budget-near": Gauge,
  "budget-pace": Gauge,
  "budgets-ok": PartyPopper,
  "total-up": TrendingUp,
  "total-down": TrendingDown,
};

/** Friendly cards that explain the month in plain words. */
export function InsightCards({ insights, columns = 3 }: { insights: Insight[]; columns?: 2 | 3 }) {
  if (insights.length === 0) return null;
  return (
    <ul className={`grid gap-3 sm:grid-cols-2 ${columns === 3 ? "lg:grid-cols-3" : ""}`} data-testid="insights">
      {insights.map((it, i) => {
        const tone = TONE[it.tone];
        const Icon = ICON[it.kind] ?? Sparkles;
        const showCategory = it.category && (it.kind === "category-up" || it.kind === "category-down" || it.kind === "top-category");
        return (
          <li
            key={it.id}
            data-kind={it.kind}
            className={`card anim-rise flex gap-3 p-4 ${tone.ring}`}
            style={{ "--i": i } as CSSProperties}
          >
            {showCategory ? (
              <CategoryIcon category={it.category as string} size={40} />
            ) : (
              <span aria-hidden="true" className={`inline-flex size-10 shrink-0 items-center justify-center rounded-xl ${tone.tile}`}>
                <Icon size={20} strokeWidth={2} />
              </span>
            )}
            <div className="min-w-0">
              <p className="sr-only">{tone.label}:</p>
              <p className="font-semibold leading-snug">{it.title}</p>
              <p className="mt-0.5 text-sm text-muted">{it.text}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
