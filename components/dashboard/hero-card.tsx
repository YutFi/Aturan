import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { CountUp } from "@/components/ui/count-up";
import { formatMoney } from "@/lib/money";

type Props = {
  currency: string;
  monthCents: number;
  /** Percent change against the same days last month, or null. */
  change: number | null;
  todayCents: number;
  todayCount: number;
  topCategory: { label: string; cents: number } | null;
  budget: { percent: number; exceeded: boolean; remainingCents: number; budgetCents: number } | null;
};

/** The one big card at the top of the dashboard: this month's spending, the budget, and today at a glance. */
export function HeroCard({ currency, monthCents, change, todayCents, todayCount, topCategory, budget }: Props) {
  const up = change !== null && change > 0;
  return (
    <section aria-label="This month" className="hero-card anim-rise h-full p-5" style={{ "--i": 0 } as CSSProperties}>
      <div className="flex items-center justify-between gap-3">
        <span className="hero-muted text-sm font-medium">Spent this month</span>
        {change !== null && (
          <span className="hero-chip inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold" title="Against the same days last month">
            {up ? <TrendingUp size={13} aria-hidden="true" /> : <TrendingDown size={13} aria-hidden="true" />}
            {change > 0 ? "+" : ""}{change}%
          </span>
        )}
      </div>
      <div className="money mt-1 truncate text-[2.6rem] leading-[1.1] font-bold"><CountUp cents={monthCents} currency={currency} /></div>
      <p className="hero-muted mt-0.5 text-xs">{change === null ? "No last-month data yet" : `${up ? "More" : "Less"} than this time last month`}</p>

      <div className="mt-4">
        {budget ? (
          <>
            <div className="hero-track h-2 overflow-hidden rounded-full" role="progressbar" aria-label="Overall budget used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, budget.percent)}>
              <div className="hero-fill h-full rounded-full" style={{ width: `${Math.min(100, Math.max(2, budget.percent))}%` }} />
            </div>
            <p className="hero-muted mt-1.5 flex justify-between gap-2 text-xs">
              <span>{budget.percent}% of budget</span>
              <span>{budget.exceeded ? `${formatMoney(-budget.remainingCents, currency)} over` : `${formatMoney(budget.remainingCents, currency)} left`}</span>
            </p>
          </>
        ) : (
          <p className="hero-muted text-xs">No monthly budget yet. <Link href="/budgets" className="font-semibold underline">Set one</Link></p>
        )}
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-white/20 pt-4">
        <Mini label="Today" value={<CountUp cents={todayCents} currency={currency} />} sub={`${todayCount} transaction${todayCount === 1 ? "" : "s"}`} />
        <Mini label="Top category" value={topCategory?.label ?? "—"} sub={topCategory ? formatMoney(topCategory.cents, currency) : "No spending yet"} />
      </dl>
    </section>
  );
}

function Mini({ label, value, sub }: { label: string; value: ReactNode; sub: string }) {
  return (
    <div className="min-w-0">
      <dt className="hero-muted text-xs">{label}</dt>
      <dd className="money mt-0.5 truncate text-lg font-bold">{value}</dd>
      <dd className="hero-muted truncate text-xs">{sub}</dd>
    </div>
  );
}
