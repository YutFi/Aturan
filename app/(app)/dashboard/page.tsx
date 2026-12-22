import { nowMs } from "@/lib/clock";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { BarChart } from "@/components/charts/bar-chart";
import { AutoTrackCard } from "@/components/autotrack/status-card";
import { computeStatus, type SetupRow } from "@/lib/autotrack";
import { MoneyFlowCard } from "@/components/dashboard/money-flow";
import { Panel } from "@/components/dashboard/panel";
import { AlertCards } from "@/components/insights/alert-cards";
import { InsightCards } from "@/components/insights/insight-cards";
import { AskBox } from "@/components/ask/ask-box";
import { EXAMPLE_QUESTIONS } from "@/lib/ask";
import { MonthSummaryCard } from "@/components/insights/month-summary-card";
import { buildAlerts } from "@/lib/alerts";
import { buildInsights } from "@/lib/insights";
import { GreetingLine } from "@/components/dashboard/greeting-line";
import { HeroCard } from "@/components/dashboard/hero-card";
import { WalletRail } from "@/components/dashboard/wallet-rail";
import { buildAccountCards } from "@/lib/accounts";
import { DonutShare } from "@/components/ui/donut";
import { ToolTile } from "@/components/ui/tool-tile";
import { computeHealth, healthInputFor } from "@/lib/health";
import { Calculator, ChevronRight, HeartPulse, PiggyBank, Receipt } from "lucide-react";
import { buildMonthSummary } from "@/lib/month-summary";
import { TransactionsPanel } from "@/components/expenses/transactions-panel";
import { requireUser } from "@/lib/auth";
import { loadBills, loadBudgets, loadCategoryRules, loadExpenses, loadProfile, loadTaxProfiles } from "@/lib/data";
import { TaxCard } from "@/components/tax/tax-card";
import { UpcomingBills } from "@/components/bills/upcoming-bills";
import { billsOverview } from "@/lib/recurring";
import { currentYearMonth, dayKeyOf, monthLabel, partsInZone, addMonths, todayRangeIso } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import {
  budgetProgress, currenciesByUse, inMonth, spendByCategory, spendByDay, splitByCurrency, totalCents, moneyFlow,
} from "@/lib/stats";
import { createClient } from "@/lib/supabase/server";
import { percentChange } from "@/lib/money";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const user = await requireUser();
  const supabase = await createClient();
  const [{ profile, ok: profileOk }, expenses, budgets, setup, captured, bills, rules, taxProfiles] = await Promise.all([
    loadProfile(supabase, user.id),
    loadExpenses(supabase),
    loadBudgets(supabase),
    supabase.from("autotrack_setups").select("*").eq("user_id", user.id).maybeSingle(),
    supabase.rpc("autotrack_stats"),
    loadBills(supabase),
    loadCategoryRules(supabase),
    loadTaxProfiles(supabase),
  ]);
  // First time here: walk them through AutoTrack. A failed lookup (e.g. migration not applied yet) never blocks the dashboard.
  if (!setup.error && !setup.data) redirect("/autotrack");
  const tz = profile.timezone;
  const setupRow = (setup.data as SetupRow | null) ?? null;
  const statsRow = Array.isArray(captured.data) ? captured.data[0] : null;
  const captureStats = !captured.error && statsRow ? { count: Number(statsRow.captured_count) || 0, lastAt: (statsRow.last_captured_at as string | null) ?? null } : null;
  const autoStatus = computeStatus(setupRow);
  // Once someone has finished or skipped setup, the dashboard never nags them about it again.
  const showAutoTrack = !(setupRow?.completed_at || setupRow?.skipped || autoStatus === "connected");
  const now = nowMs();
  const ym = currentYearMonth(now, tz);
  const prev = addMonths(ym, -1);

  const monthEntries = inMonth(expenses.entries, ym, tz);
  const monthRows = inMonth(expenses.rows, ym, tz);
  const prevRows = inMonth(expenses.rows, prev, tz);
  const today = todayRangeIso(now, tz);
  const todayRows = expenses.rows.filter((r) => r.transaction_date >= today.from && r.transaction_date < today.to);

  const currencies = currenciesByUse(monthRows.length > 0 ? monthRows : expenses.rows, profile.default_currency);
  const primary = currencies[0] ?? profile.default_currency;
  const others = currencies.filter((c) => c !== primary);

  const byCurrency = splitByCurrency(monthRows);
  const month = byCurrency.get(primary) ?? [];
  const prevMonth = splitByCurrency(prevRows).get(primary) ?? [];
  const todayPrimary = splitByCurrency(todayRows).get(primary) ?? [];
  const categories = spendByCategory(month);
  const monthTotal = totalCents(month);
  const dayOfMonth = partsInZone(now, tz).day;
  // Like for like: the first N days of this month against the first N days of last month.
  const prevSoFar = prevMonth.filter((r) => partsInZone(r.transaction_date, tz).day <= dayOfMonth);
  const change = percentChange(monthTotal, totalCents(prevSoFar));
  const overall = budgets.rows.find((b) => b.category === "Overall" && b.currency === primary);
  const overallProgress = overall ? budgetProgress(overall, monthRows) : null;
  const insights = buildInsights({
    currency: primary, timeZone: tz, month: ym, monthRows: month, prevRows: prevMonth, budgets: budgets.rows, today: dayOfMonth,
    historyRows: splitByCurrency(expenses.rows).get(primary) ?? [],
  }).slice(0, 2);

  const health = computeHealth(healthInputFor({ entries: expenses.entries, rows: expenses.rows, budgets: budgets.rows, currency: primary, timeZone: tz, now }));

  const accountCards = buildAccountCards({ entries: expenses.entries, currency: primary, timeZone: tz, now });
  const summary = buildMonthSummary({ currency: primary, timeZone: tz, month: ym, monthRows: month, prevRows: prevMonth, today: dayOfMonth });

  const daily = spendByDay(month, ym, tz).map((d) => ({
    label: String(d.day),
    value: d.cents,
    highlight: d.day === dayOfMonth,
    tooltip: `${d.day} ${monthLabel(ym)}: ${formatMoney(d.cents, primary)}`,
  }));

  // Hidden until the bills database update has been run, so the dashboard never shows a broken card.
  const billsView = bills.missing || bills.error ? null : billsOverview(bills.rows, expenses.rows, tz, dayKeyOf(now, tz));

  // Odd payments, double charges and bills that cost more. Quiet when the bills update has not been run.
  const alerts = buildAlerts({ rows: expenses.rows, bills: bills.missing || bills.error ? [] : bills.rows, timeZone: tz, now }).slice(0, 3);

  const flow = moneyFlow(monthEntries.filter((r) => r.currency === primary));
  const hasFlow = flow.receivedCents > 0 || flow.toppedUpCents > 0;

  const hadError = expenses.error || budgets.error || !profileOk;

  return (
    <div className="space-y-6">
      <h1 className="sr-only">Dashboard</h1>
      <div className="flex items-start justify-between gap-3">
        <GreetingLine month={monthLabel(ym, true)} />
        <p className="shrink-0 rounded-full bg-surface-2 px-3 py-1.5 text-xs font-semibold text-muted">{monthLabel(ym, true)}{others.length > 0 ? ` · ${primary}` : ""}</p>
      </div>

      {hadError && (
        <p role="alert" className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">
          Some of your data could not be loaded. Pull to refresh, or check that the database migrations have run.
        </p>
      )}

      <WalletRail
        currency={primary}
        now={now}
        accounts={accountCards}
        hero={
          <HeroCard
          currency={primary}
          monthCents={monthTotal}
          change={change}
          todayCents={totalCents(todayPrimary)}
          todayCount={todayPrimary.length}
          topCategory={categories[0] ? { label: categories[0].label, cents: categories[0].cents } : null}
          budget={overallProgress}
        />
        }
      />

      <nav aria-label="Quick actions" className="grid grid-cols-4 gap-2">
        <ToolTile href="/bills" label="Bills" icon={Receipt} tint="#f59e0b" />
        <ToolTile href="/budgets" label="Budgets" icon={PiggyBank} tint="#10b981" />
        <ToolTile href="/health" label="Health" icon={HeartPulse} tint="#f43f5e" />
        <ToolTile href="/loan" label="Loan" icon={Calculator} tint="#0ea5e9" />
      </nav>

      {showAutoTrack && <AutoTrackCard row={setupRow} stats={captureStats} timeZone={tz} />}

      <AlertCards alerts={alerts} />

      {summary && <MonthSummaryCard summary={summary} />}

      <AskBox examples={EXAMPLE_QUESTIONS.slice(0, 4)} />

      {insights.length > 0 && (
        <section aria-labelledby="insights-title" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 id="insights-title" className="text-base font-semibold">For you this month</h2>
            <Link href="/analytics" className="inline-flex min-h-11 items-center px-1 text-sm text-accent-strong">See more</Link>
          </div>
          <InsightCards insights={insights} />
        </section>
      )}

      {health.score !== null && (
        <Link href="/health" className="card press flex items-center gap-4 p-4">
          <span className="money inline-flex size-14 shrink-0 items-center justify-center rounded-2xl bg-accent/15 text-2xl font-bold text-accent-strong" aria-hidden="true">{health.score}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-muted">Money health</span>
            <span className="block font-semibold">{health.title}</span>
            {health.nextStep && <span className="block truncate text-xs text-muted">{health.nextStep}</span>}
          </span>
          <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-muted" />
        </Link>
      )}

      {billsView && (billsView.bills.length > 0 || billsView.suggestions.length > 0) && <UpcomingBills overview={billsView} />}

      <TaxCard rows={taxProfiles.rows} today={dayKeyOf(now, tz)} />

      {hasFlow && <MoneyFlowCard flow={flow} currency={primary} />}


      {others.length > 0 && (
        <p className="card px-4 py-3 text-sm text-muted">
          Other currencies this month (never added to the totals above):{" "}
          {others.map((c) => `${c} ${formatMoney(totalCents(byCurrency.get(c) ?? []), c)}`).join(" · ")}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Daily spending">
          <BarChart bars={daily} ariaLabel={`Daily spending in ${monthLabel(ym, true)}`} labelEvery={5} />
        </Panel>
        <Panel title="Where it went" action={<Link href="/analytics" className="inline-flex min-h-11 items-center px-1 text-sm text-accent-strong">Analytics</Link>}>
          <DonutShare slices={categories} currency={primary} empty="Add an expense to see where your money goes." />
        </Panel>
      </div>

      <TransactionsPanel
        rows={expenses.entries.slice(0, 300)}
        timeZone={tz}
        defaultCurrency={profile.default_currency}
        rules={rules}
        truncated={expenses.truncated || expenses.entries.length > 300}
      />
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-6">
      <div className="skeleton h-14 w-44 rounded-lg" />
      <div className="skeleton h-60 rounded-[1.75rem]" />
      <div className="grid grid-cols-4 gap-2">
        {[0, 1, 2, 3].map((i) => (<div key={i} className="skeleton h-20 rounded-2xl" />))}
      </div>
      <div className="skeleton h-48 rounded-3xl" />
    </div>
  );
}
