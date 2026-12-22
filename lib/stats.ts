/**
 * Pure spending calculations. Nothing here adds different currencies together:
 * callers pass rows that are already for one currency (see `splitByCurrency`).
 */
import { CATEGORIES, type EntryType } from "@/lib/categories";
import {
  addMonths, daysInMonth, dayKeyOf, monthKey, monthKeyOf, partsInZone, type YearMonth,
} from "@/lib/dates";
import { percentChange, toCents } from "@/lib/money";
import { cleanShopName, shopKeyOf } from "@/lib/shop-name";

export type ExpenseRow = {
  id: string;
  amount: string | number;
  currency: string;
  merchant: string;
  category: string;
  payment_method: string | null;
  source: string;
  transaction_date: string;
  /** Missing on rows from before money-in existed: those are all spending. */
  entry_type?: EntryType;
  from_account?: string | null;
  to_account?: string | null;
  /** Set when the amount above was converted to ringgit from another currency. */
  original_amount?: string | number | null;
  original_currency?: string | null;
  fx_rate?: string | number | null;
  fx_rate_date?: string | null;
  fx_source?: string | null;
};

export const entryTypeOf = (r: Pick<ExpenseRow, "entry_type">): EntryType => r.entry_type ?? "expense";

/** Only the rows that count as spending (not money received, not wallet top-ups). */
export const spendingOnly = (rows: ExpenseRow[]): ExpenseRow[] => rows.filter((r) => entryTypeOf(r) === "expense");

export type MoneyFlow = { spentCents: number; receivedCents: number; toppedUpCents: number; netCents: number };

/** Spent vs received vs topped up for rows that are already in one currency. Net = received - spent. */
export function moneyFlow(rows: ExpenseRow[]): MoneyFlow {
  let spentCents = 0, receivedCents = 0, toppedUpCents = 0;
  for (const r of rows) {
    const c = toCents(r.amount);
    const t = entryTypeOf(r);
    if (t === "expense") spentCents += c;
    else if (t === "income") receivedCents += c;
    else toppedUpCents += c;
  }
  return { spentCents, receivedCents, toppedUpCents, netCents: receivedCents - spentCents };
}

export type BudgetRow = {
  id: string;
  category: string;
  amount: string | number;
  currency: string;
  period: string;
};

export function totalCents(rows: ExpenseRow[]): number {
  return rows.reduce((sum, r) => sum + toCents(r.amount), 0);
}

export function splitByCurrency(rows: ExpenseRow[]): Map<string, ExpenseRow[]> {
  const out = new Map<string, ExpenseRow[]>();
  for (const r of rows) {
    const list = out.get(r.currency);
    if (list) list.push(r);
    else out.set(r.currency, [r]);
  }
  return out;
}

/** Currencies present, the preferred one first, then by number of rows. */
export function currenciesByUse(rows: ExpenseRow[], preferred: string): string[] {
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.currency, (counts.get(r.currency) ?? 0) + 1);
  const list = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  return list.includes(preferred) ? [preferred, ...list.filter((c) => c !== preferred)] : list;
}

export function inMonth(rows: ExpenseRow[], ym: YearMonth, timeZone: string): ExpenseRow[] {
  const key = monthKey(ym);
  return rows.filter((r) => monthKeyOf(r.transaction_date, timeZone) === key);
}

export type Slice = { label: string; cents: number; share: number };

function toSlices(map: Map<string, number>): Slice[] {
  const total = [...map.values()].reduce((a, b) => a + b, 0);
  return [...map.entries()]
    .map(([label, cents]) => ({ label, cents, share: total > 0 ? cents / total : 0 }))
    .sort((a, b) => b.cents - a.cents || a.label.localeCompare(b.label));
}

function sumBy(rows: ExpenseRow[], key: (r: ExpenseRow) => string): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + toCents(r.amount));
  return m;
}

export function spendByCategory(rows: ExpenseRow[]): Slice[] {
  return toSlices(sumBy(rows, (r) => (CATEGORIES as readonly string[]).includes(r.category) ? r.category : "Other"));
}

export function spendByPaymentMethod(rows: ExpenseRow[]): Slice[] {
  return toSlices(sumBy(rows, (r) => r.payment_method ?? "Not stated"));
}

/** Variants of one shop ("GRAB*A-123", "Grab Malaysia") count together, under the clean name. */
export function topMerchants(rows: ExpenseRow[], limit = 5): Slice[] {
  const names = new Map<string, string>();
  const totals = sumBy(rows, (r) => {
    const key = shopKeyOf(r.merchant) || r.merchant;
    if (!names.has(key)) names.set(key, cleanShopName(r.merchant));
    return key;
  });
  const byName = new Map<string, number>();
  for (const [key, cents] of totals) byName.set(names.get(key) ?? key, cents);
  return toSlices(byName).slice(0, limit);
}

/** One entry per day of the month, including days with no spending. */
export function spendByDay(rows: ExpenseRow[], ym: YearMonth, timeZone: string): Array<{ day: number; cents: number }> {
  const map = sumBy(rows, (r) => dayKeyOf(r.transaction_date, timeZone));
  return Array.from({ length: daysInMonth(ym) }, (_, i) => {
    const day = i + 1;
    return { day, cents: map.get(`${monthKey(ym)}-${String(day).padStart(2, "0")}`) ?? 0 };
  });
}

export function spendByMonth(rows: ExpenseRow[], months: YearMonth[], timeZone: string): Array<{ ym: YearMonth; cents: number }> {
  const map = sumBy(rows, (r) => monthKeyOf(r.transaction_date, timeZone));
  return months.map((ym) => ({ ym, cents: map.get(monthKey(ym)) ?? 0 }));
}

/** The last `count` months ending at `end`, oldest first. */
export function lastMonths(end: YearMonth, count: number): YearMonth[] {
  return Array.from({ length: count }, (_, i) => addMonths(end, i - (count - 1)));
}

/** Total spend per weekday (index 0 = Sunday) for the given rows. */
export function spendByWeekday(rows: ExpenseRow[], timeZone: string): number[] {
  const out = Array<number>(7).fill(0);
  for (const r of rows) out[partsInZone(r.transaction_date, timeZone).weekday] += toCents(r.amount);
  return out;
}

export type MonthComparison = {
  currentCents: number;
  previousCents: number;
  changePercent: number | null;
  categories: Array<{ category: string; currentCents: number; previousCents: number; deltaCents: number }>;
};

export function compareMonths(current: ExpenseRow[], previous: ExpenseRow[]): MonthComparison {
  const cur = sumBy(current, (r) => r.category);
  const prev = sumBy(previous, (r) => r.category);
  const names = new Set([...cur.keys(), ...prev.keys()]);
  const categories = [...names]
    .map((category) => {
      const c = cur.get(category) ?? 0;
      const p = prev.get(category) ?? 0;
      return { category, currentCents: c, previousCents: p, deltaCents: c - p };
    })
    .sort((a, b) => Math.abs(b.deltaCents) - Math.abs(a.deltaCents));
  const currentCents = totalCents(current);
  const previousCents = totalCents(previous);
  return { currentCents, previousCents, changePercent: percentChange(currentCents, previousCents), categories };
}

export type BudgetProgress = {
  budgetCents: number;
  spentCents: number;
  remainingCents: number;
  /** Not capped, so 130 means 30% over. */
  percent: number;
  exceeded: boolean;
};

/** `monthRows` are this month's expenses. "Overall" budgets count every category. */
export function budgetProgress(budget: BudgetRow, monthRows: ExpenseRow[]): BudgetProgress {
  const relevant = monthRows.filter(
    (r) => r.currency === budget.currency && (budget.category === "Overall" || r.category === budget.category),
  );
  const budgetCents = toCents(budget.amount);
  const spentCents = totalCents(relevant);
  return {
    budgetCents,
    spentCents,
    remainingCents: budgetCents - spentCents,
    percent: budgetCents > 0 ? Math.round((spentCents / budgetCents) * 100) : 0,
    exceeded: spentCents > budgetCents,
  };
}

