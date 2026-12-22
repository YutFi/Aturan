import { nowMs } from "@/lib/clock";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { requireUser } from "@/lib/auth";
import { loadBudgets, loadExpenses, loadProfile } from "@/lib/data";
import { currentYearMonth, monthLabel } from "@/lib/dates";
import { computeHealth, healthInputFor } from "@/lib/health";
import { currenciesByUse, inMonth } from "@/lib/stats";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Money health" };

export default function HealthPage() {
  return (
    <Suspense fallback={<div aria-hidden="true" className="skeleton h-72 rounded-3xl" />}>
      <Health />
    </Suspense>
  );
}

const BAND_COLOR = { great: "var(--good)", good: "var(--good)", fair: "var(--warning)", low: "var(--danger)", none: "var(--muted)" } as const;

async function Health() {
  const user = await requireUser();
  const supabase = await createClient();
  const [{ profile }, expenses, budgets] = await Promise.all([loadProfile(supabase, user.id), loadExpenses(supabase), loadBudgets(supabase)]);
  const tz = profile.timezone;
  const now = nowMs();
  const ym = currentYearMonth(now, tz);
  const monthRows = inMonth(expenses.rows, ym, tz);
  const primary = currenciesByUse(monthRows.length > 0 ? monthRows : expenses.rows, profile.default_currency)[0] ?? profile.default_currency;
  const health = computeHealth(healthInputFor({ entries: expenses.entries, rows: expenses.rows, budgets: budgets.rows, currency: primary, timeZone: tz, now }));

  const R = 52;
  const C = 2 * Math.PI * R;
  const color = BAND_COLOR[health.band];

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageHeader title="Money health" sub={`${monthLabel(ym, true)} · based on ${primary} only`} />

      <section aria-label="Your score" className="card flex flex-col items-center gap-1 p-6 text-center">
        <div className="relative size-44">
          <svg viewBox="0 0 120 120" role="img" aria-label={health.score === null ? "No score yet" : `Score ${health.score} out of 100`} className="size-full -rotate-90">
            <circle cx="60" cy="60" r={R} fill="none" stroke="var(--surface-2)" strokeWidth="10" />
            {health.score !== null && (
              <circle cx="60" cy="60" r={R} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(health.score / 100) * C} ${C}`} />
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="money text-5xl font-bold" data-testid="health-score">{health.score ?? "—"}</span>
            <span className="text-xs text-muted">out of 100</span>
          </div>
        </div>
        <h2 className="mt-2 text-xl font-bold">{health.title}</h2>
        {health.nextStep && <p className="max-w-sm text-sm text-muted">{health.nextStep}</p>}
      </section>

      {health.factors.length > 0 && (
        <section aria-label="What goes into it" className="card divide-y divide-border overflow-hidden">
          {health.factors.map((f) => (
            <div key={f.id} className="space-y-2 p-4">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="font-semibold">{f.label}</h3>
                <span className="money text-sm font-semibold">{Math.round(f.score)}<span className="font-normal text-muted">/100</span></span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="presentation">
                <div className="h-full rounded-full" style={{ width: `${Math.max(3, f.score)}%`, background: f.score >= 60 ? "var(--good)" : f.score >= 40 ? "var(--warning)" : "var(--danger)" }} />
              </div>
              <p className="text-sm text-muted">{f.detail}</p>
            </div>
          ))}
        </section>
      )}

      <p className="px-1 text-xs leading-relaxed text-muted">
        The score uses only what is already in Aturan: money kept, <Link href="/budgets" className="underline">budget</Link> pace, spending against last month and how often you log. A part with no data, like a missing budget, is left out rather than counted against you. It is a guide, not financial advice.
      </p>
    </div>
  );
}
