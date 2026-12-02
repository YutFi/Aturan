import { nowMs } from "@/lib/clock";
import type { Metadata } from "next";
import { Suspense } from "react";
import { BudgetsManager, type BudgetItem } from "@/components/budgets/budgets-manager";
import { requireUser } from "@/lib/auth";
import { loadBudgets, loadExpenses, loadProfile } from "@/lib/data";
import { currentYearMonth, monthLabel, monthRangeIso } from "@/lib/dates";
import { budgetProgress } from "@/lib/stats";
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
  const ym = currentYearMonth(nowMs(), profile.timezone);
  const [budgets, expenses] = await Promise.all([
    loadBudgets(supabase),
    loadExpenses(supabase, monthRangeIso(ym, profile.timezone)),
  ]);

  const items: BudgetItem[] = budgets.rows
    .map((b) => ({
      id: b.id, category: b.category, currency: b.currency, amount: String(b.amount),
      progress: budgetProgress(b, expenses.rows),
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
      <BudgetsManager items={items} defaultCurrency={profile.default_currency} />
    </div>
  );
}
