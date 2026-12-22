import { nowMs } from "@/lib/clock";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BarChart } from "@/components/charts/bar-chart";
import { ShareList } from "@/components/charts/share-list";
import { Panel } from "@/components/dashboard/panel";
import { InsightCards } from "@/components/insights/insight-cards";
import { MonthSummaryCard } from "@/components/insights/month-summary-card";
import { buildInsights } from "@/lib/insights";
import { buildMonthSummary } from "@/lib/month-summary";
import { requireUser } from "@/lib/auth";
import { loadBudgets, loadExpenses, loadProfile } from "@/lib/data";
import { addMonths, currentYearMonth, daysInMonth, monthKey, monthLabel, partsInZone, WEEKDAY_LABELS, type YearMonth } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import {
  compareMonths, currenciesByUse, inMonth, lastMonths, spendByCategory, spendByMonth, spendByPaymentMethod,
  spendByWeekday, splitByCurrency, topMerchants,
} from "@/lib/stats";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Analytics" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function AnalyticsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<div aria-hidden="true" className="h-64 animate-pulse rounded-2xl bg-surface" />}>
      <Analytics searchParams={searchParams} />
    </Suspense>
  );
}

function first(v: string | string[] | undefined) {
  return Array.isArray(v) ? v[0] : v;
}

function parseMonth(value: string | undefined): YearMonth | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value ?? "");
  return m ? { year: Number(m[1]), month: Number(m[2]) } : null;
}

async function Analytics({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const user = await requireUser();
  const supabase = await createClient();
  const [{ profile }, expenses, budgets] = await Promise.all([loadProfile(supabase, user.id), loadExpenses(supabase), loadBudgets(supabase)]);
  const tz = profile.timezone;
  const thisMonth = currentYearMonth(nowMs(), tz);
  const selected = parseMonth(first(params.month)) ?? thisMonth;
  const prev = addMonths(selected, -1);

  const currencies = currenciesByUse(expenses.rows, profile.default_currency);
  const requested = first(params.currency);
  const currency = requested && currencies.includes(requested) ? requested : (currencies[0] ?? profile.default_currency);
  const rows = splitByCurrency(expenses.rows).get(currency) ?? [];

  const monthRows = inMonth(rows, selected, tz);
  const prevRows = inMonth(rows, prev, tz);
  const comparison = compareMonths(monthRows, prevRows);
  const categories = spendByCategory(monthRows);
  const methods = spendByPaymentMethod(monthRows);
  const merchants = topMerchants(monthRows, 5);
  const trendMonths = lastMonths(selected, 6);
  const trend = spendByMonth(rows, trendMonths, tz);
  const weekday = spendByWeekday(monthRows, tz);

  const isCurrent = monthKey(selected) === monthKey(thisMonth);
  const elapsedDays = isCurrent ? Math.max(1, partsInZone(nowMs(), tz).day) : daysInMonth(selected);
  const avgPerDay = Math.round(comparison.currentCents / elapsedDays);
  const busiest = weekday.reduce((best, v, i) => (v > weekday[best] ? i : best), 0);
  const biggest = [...monthRows].sort((a, b) => Number(b.amount) - Number(a.amount))[0];

  const insights = buildInsights({
    currency, timeZone: tz, month: selected, monthRows, prevRows, budgets: budgets.rows,
    today: isCurrent ? partsInZone(nowMs(), tz).day : null,
  });
  const summary = buildMonthSummary({
    currency, timeZone: tz, month: selected, monthRows, prevRows, today: isCurrent ? partsInZone(nowMs(), tz).day : null,
  });
  const busiestDay = weekday[busiest] > 0 && monthRows.length > 0 ? WEEKDAY_LABELS[busiest] : null;
  const biggestText = biggest ? `${formatMoney(Math.round(Number(biggest.amount) * 100), currency)} at ${biggest.merchant}` : null;

  const link = (m: YearMonth, c = currency) => `/analytics?month=${monthKey(m)}&currency=${c}`;
  const next = addMonths(selected, 1);

  return (
    <div className="space-y-5">
      <header className="space-y-3">
        <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Month" className="flex items-center gap-1">
            <Link href={link(prev)} className="inline-flex h-11 items-center rounded-xl border border-border px-3 text-sm">← {monthLabel(prev)}</Link>
            <span className="px-3 font-medium">{monthLabel(selected, true)}</span>
            {monthKey(next) <= monthKey(thisMonth) ? (
              <Link href={link(next)} className="inline-flex h-11 items-center rounded-xl border border-border px-3 text-sm">{monthLabel(next)} →</Link>
            ) : (
              <span aria-hidden="true" className="inline-flex h-11 items-center rounded-xl border border-transparent px-3 text-sm text-transparent">{monthLabel(next)} →</span>
            )}
          </nav>
          {currencies.length > 1 && (
            <nav aria-label="Currency" className="flex gap-1">
              {currencies.map((c) => (
                <Link key={c} href={link(selected, c)} aria-current={c === currency ? "true" : undefined} className={`inline-flex h-11 items-center rounded-xl border px-3 text-sm ${c === currency ? "border-accent bg-accent/10 text-accent-strong" : "border-border text-muted"}`}>{c}</Link>
              ))}
            </nav>
          )}
        </div>
        {currencies.length > 1 && <p className="text-xs text-muted">Currencies are never added together. Pick one to see its analytics.</p>}
      </header>

      {expenses.error && <p role="alert" className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">Your expenses could not be loaded. Please refresh.</p>}

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-8 text-center">
          <p className="font-medium">Nothing to analyse yet</p>
          <p className="mt-1 text-sm text-muted">Charts appear once you have added some expenses.</p>
        </div>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Month summary">
            <Stat label="Total" value={formatMoney(comparison.currentCents, currency)} />
            <Stat label="Transactions" value={String(monthRows.length)} />
            <Stat label="Daily average" value={formatMoney(avgPerDay, currency)} />
          </section>

          {summary && <MonthSummaryCard summary={summary} />}

          {insights.length > 0 && (
            <section aria-labelledby="insights-title" className="space-y-3">
              <h2 id="insights-title" className="text-base font-semibold">What stands out</h2>
              <InsightCards insights={insights} />
              {(busiestDay || biggestText) && (
                <p className="text-sm text-muted">
                  {busiestDay && <>{busiestDay} is usually your most expensive day. </>}
                  {biggestText && <>Your biggest purchase was {biggestText}.</>}
                </p>
              )}
            </section>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Last 6 months">
              <BarChart
                ariaLabel={`Monthly spending for the 6 months to ${monthLabel(selected, true)}`}
                bars={trend.map((t) => ({ label: monthLabel(t.ym), value: t.cents, highlight: monthKey(t.ym) === monthKey(selected), tooltip: `${monthLabel(t.ym, true)}: ${formatMoney(t.cents, currency)}` }))}
              />
            </Panel>
            <Panel title="By weekday">
              <BarChart
                ariaLabel="Spending by day of the week"
                bars={weekday.map((v, i) => ({ label: WEEKDAY_LABELS[i], value: v, highlight: i === busiest && v > 0, tooltip: `${WEEKDAY_LABELS[i]}: ${formatMoney(v, currency)}` }))}
              />
            </Panel>
            <Panel title="Category distribution">
              <ShareList slices={categories} currency={currency} byCategory empty="No spending this month." />
            </Panel>
            <Panel title="Payment methods">
              <ShareList slices={methods} currency={currency} empty="No spending this month." />
            </Panel>
            <Panel title="Top merchants">
              <ShareList slices={merchants} currency={currency} empty="No spending this month." />
            </Panel>
            <Panel title={`${monthLabel(selected)} vs ${monthLabel(prev)}`}>
              {comparison.categories.length === 0 ? (
                <p className="text-sm text-muted">No data in either month.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <caption className="sr-only">Spending by category compared with the previous month</caption>
                    <thead>
                      <tr className="text-left text-xs text-muted">
                        <th scope="col" className="pb-2 font-medium">Category</th>
                        <th scope="col" className="pb-2 pl-3 text-right font-medium">{monthLabel(prev)}</th>
                        <th scope="col" className="pb-2 pl-3 text-right font-medium">{monthLabel(selected)}</th>
                        <th scope="col" className="pb-2 pl-3 text-right font-medium">Change</th>
                      </tr>
                    </thead>
                    <tbody className="tabular-nums">
                      {comparison.categories.map((c) => (
                        <tr key={c.category} className="border-t border-border">
                          <th scope="row" className="py-2 pr-2 text-left font-normal">{c.category}</th>
                          <td className="py-2 pl-3 text-right whitespace-nowrap text-muted">{formatMoney(c.previousCents, currency)}</td>
                          <td className="py-2 pl-3 text-right whitespace-nowrap">{formatMoney(c.currentCents, currency)}</td>
                          <td className={`py-2 pl-3 text-right whitespace-nowrap ${c.deltaCents > 0 ? "text-warning" : c.deltaCents < 0 ? "text-good" : "text-muted"}`}>
                            {c.deltaCents > 0 ? "+" : c.deltaCents < 0 ? "−" : ""}{formatMoney(Math.abs(c.deltaCents), currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-3 text-sm text-muted">
                    Total: {formatMoney(comparison.currentCents, currency)} vs {formatMoney(comparison.previousCents, currency)}
                    {comparison.changePercent !== null && ` (${comparison.changePercent > 0 ? "+" : ""}${comparison.changePercent}%)`}
                  </p>
                </div>
              )}
            </Panel>
          </div>
        </>
      )}
      <p className="text-xs text-muted">Totals include test expenses from the parser test and setup test until you delete them in Settings.</p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1.5 truncate text-xl font-semibold tabular-nums">{value}</div>
    </div>
  );
}
