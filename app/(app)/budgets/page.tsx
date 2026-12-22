import { nowMs } from "@/lib/clock";
import type { Metadata } from "next";
import { Suspense } from "react";
import { BudgetsManager, type BudgetItem } from "@/components/budgets/budgets-manager";
import { BudgetSuggestions } from "@/components/budgets/budget-suggestions";
import { requireUser } from "@/lib/auth";
import { loadBudgets, loadExpenses, loadProfile } from "@/lib/data";
import { budgetPace, HISTORY_MONTHS, suggestBudgets } from "@/lib/budget-helper";
import { addMonths, currentYearMonth, monthLabel, monthRangeIso, partsInZone } from "@/lib/dates";
import { budgetProgress, inMonth } from "@/lib/stats";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Budgets" };

export default function BudgetsPage() {
  return (
    <Suspense fallback={<div aria-hidden="true" className="h-40 animate-pulse rounded-2xl bg-surface" />}>
      <Budgets />
    </Suspense>
  );
}

async function Budgets() {
  const user = await requireUser();
  const supabase = await createClient();
  const { profile } = await loadProfile(supabase, user.id);
  const now = nowMs();
  const tz = profile.timezone;
  const ym = currentYearMonth(now, tz);
  // This month plus the finished months before it, which the suggestions and the pace check look back over.
  const range = { from: monthRangeIso(addMonths(ym, -HISTORY_MONTHS), tz).from, to: monthRangeIso(ym, tz).to };
  const [budgets, expenses] = await Promise.all([loadBudgets(supabase), loadExpenses(supabase, range)]);

  const monthRows = inMonth(expenses.rows, ym, tz);
  const today = partsInZone(now, tz).day;
  const items: BudgetItem[] = budgets.rows
    .map((b) => ({
      id: b.id, category: b.category, currency: b.currency, amount: String(b.amount),
      progress: budgetProgress(b, monthRows),
      pace: budgetPace({
        budget: b, month: ym, today, timeZone: tz,
        monthRows: monthRows.filter((r) => r.currency === b.currency),
        historyRows: expenses.rows.filter((r) => r.currency === b.currency),
      }),
    }))
    .sort((a, b) => (a.category === "Overall" ? -1 : b.category === "Overall" ? 1 : b.progress.percent - a.progress.percent));

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Budgets</h1>
        <p className="mt-1 text-sm text-muted">{monthLabel(ym, true)} · limits reset on the 1st of each month.</p>
      </header>
      {(budgets.error || expenses.error) && (
        <p role="alert" className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">Some data could not be loaded. Please refresh.</p>
      )}
      <BudgetsManager items={items} />
      <BudgetSuggestions
        {...suggestBudgets({ timeZone: tz, month: ym, rows: expenses.rows.filter((r) => r.currency === "MYR"), budgets: budgets.rows.filter((b) => b.currency === "MYR") })}
      />
    </div>
  );
}
