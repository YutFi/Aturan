import { CategoryIcon } from "@/components/ui/category-icon";
import type { MonthSummary } from "@/lib/month-summary";

const TREND_TEXT = { up: "text-warning", down: "text-good", same: "text-muted" } as const;

/** A short plain-language paragraph about where this month's money went. */
export function MonthSummaryCard({ summary, title = "Where your money went" }: { summary: MonthSummary; title?: string }) {
  return (
    <section className="card p-4 sm:p-5" aria-labelledby="month-summary-title" data-testid="month-summary">
      <h2 id="month-summary-title" className="text-base font-semibold">{title}</h2>
      <p className="mt-2 font-medium leading-snug">{summary.headline}</p>
      <p className="mt-1 text-sm text-muted">{summary.where}</p>
      {summary.compare && (
        <p className={`mt-1 text-sm ${summary.trend ? TREND_TEXT[summary.trend] : "text-muted"}`} data-trend={summary.trend ?? undefined}>{summary.compare}</p>
      )}
      <ul className="mt-3 space-y-2" aria-label="Top categories">
        {summary.top.map((t) => (
          <li key={t.category} className="flex items-center gap-3">
            <CategoryIcon category={t.category} size={28} />
            <div className="min-w-0 flex-1">
              <div className="flex justify-between gap-2 text-sm"><span className="truncate">{t.category}</span><span className="text-muted">{t.percent}%</span></div>
              <div aria-hidden="true" className="mt-1 h-1.5 rounded-full bg-surface"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(t.percent, 3)}%` }} /></div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
