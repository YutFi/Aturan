/**
 * Builds the three monthly files (CSV, JSON, report model for the PDF) from one month of
 * expenses. Pure functions: no network, no database. Currencies are never added together.
 */
import { toCsv } from "@/lib/csv";
import { addMonths, monthKey, monthRangeIso, type YearMonth } from "@/lib/dates";
import { ENTRY_TYPE_LABELS } from "@/lib/categories";
import { toCents } from "@/lib/money";
import {
  budgetProgress, entryTypeOf, moneyFlow, spendingOnly, spendByCategory, spendByDay, spendByPaymentMethod, splitByCurrency, topMerchants,
  type BudgetProgress, type BudgetRow, type ExpenseRow, type Slice,
} from "@/lib/stats";

export const ARCHIVE_FORMAT = "aturan-monthly-backup";
export const ARCHIVE_VERSION = 1;

/** Columns saved in the backup. `user_id` is deliberately left out: a backup is portable. */
export const ARCHIVE_COLUMNS =
  "id, amount, currency, merchant, category, payment_method, entry_type, from_account, to_account, raw_text, source, transaction_date, created_at, updated_at";

export type ArchiveExpense = ExpenseRow & {
  raw_text: string | null;
  created_at: string;
  updated_at: string;
};

export type ArchiveBudget = { category: string; amount: string | number; currency: string; period: string };

export type MonthlyBackupJson = {
  format: typeof ARCHIVE_FORMAT;
  version: typeof ARCHIVE_VERSION;
  period: string;
  timezone: string;
  generated_at: string;
  range: { from: string; to: string };
  expense_count: number;
  expenses: ArchiveExpense[];
  budgets: ArchiveBudget[];
};

export function parsePeriod(period: string): YearMonth | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(period);
  return m ? { year: Number(m[1]), month: Number(m[2]) } : null;
}

export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

/** "Aturan Archive/<year>" in the user's own Drive (created automatically on the first backup). */
export function folderPathFor(ym: YearMonth): string[] {
  return ["Aturan Archive", String(ym.year)];
}

/** "2026-09" -> "2026-09-01_to_2026-09-30": the first and last day the file covers. */
export function periodRange(period: string): string {
  const ym = parsePeriod(period);
  if (!ym) return period;
  const last = new Date(Date.UTC(ym.year, ym.month, 0)).getUTCDate();
  return `${period}-01_to_${period}-${String(last).padStart(2, "0")}`;
}

/** File names carry the date range they cover, e.g. Aturan_Backup_2026-09-01_to_2026-09-30.json */
export function fileNamesFor(period: string) {
  const range = periodRange(period);
  return {
    pdf: `Aturan_Report_${range}.pdf`,
    csv: `Aturan_Transactions_${range}.csv`,
    json: `Aturan_Backup_${range}.json`,
  };
}

export function sortExpenses<T extends { transaction_date: string; id: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => a.transaction_date.localeCompare(b.transaction_date) || a.id.localeCompare(b.id));
}

export function buildBackupJson(o: {
  ym: YearMonth;
  timezone: string;
  expenses: ArchiveExpense[];
  budgets: ArchiveBudget[];
  generatedAt: string;
}): MonthlyBackupJson {
  const sorted = sortExpenses(o.expenses);
  return {
    format: ARCHIVE_FORMAT,
    version: ARCHIVE_VERSION,
    period: monthKey(o.ym),
    timezone: o.timezone,
    generated_at: o.generatedAt,
    range: monthRangeIso(o.ym, o.timezone),
    expense_count: sorted.length,
    expenses: sorted,
    budgets: o.budgets,
  };
}

export function buildCsv(expenses: ArchiveExpense[], timezone: string): string {
  const fmt = new Intl.DateTimeFormat("sv-SE", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  return toCsv(
    ["Date", "Type", "Amount", "Currency", "Merchant", "From", "To", "Category", "Payment method", "Source", "Transaction ID"],
    sortExpenses(expenses).map((e) => [
      fmt.format(new Date(e.transaction_date)),
      ENTRY_TYPE_LABELS[entryTypeOf(e)],
      Number(e.amount).toFixed(2),
      e.currency,
      e.merchant,
      e.from_account ?? "",
      e.to_account ?? "",
      e.category,
      e.payment_method ?? "",
      e.source,
      e.id,
    ]),
  );
}

export type PreviousTotals = Record<string, Record<string, number>>; // monthKey -> currency -> cents

export type CurrencyReport = {
  currency: string;
  /** Spending only. */
  totalCents: number;
  /** Money received and wallet top-ups in the month: reported next to spending, never inside it. */
  receivedCents: number;
  toppedUpCents: number;
  count: number;
  averageCents: number;
  highest: { merchant: string; cents: number; date: string } | null;
  lowest: { merchant: string; cents: number; date: string } | null;
  byCategory: Slice[];
  byMethod: Slice[];
  topMerchants: Slice[];
  daily: Array<{ day: number; cents: number }>;
  budgets: Array<{ category: string } & BudgetProgress>;
  /** Up to three earlier months, newest first. `totalCents` is null when that month is unknown. */
  previous: Array<{ period: string; totalCents: number | null; changePercent: number | null }>;
};

export type MonthReport = {
  period: string;
  label: string;
  timezone: string;
  generatedAt: string;
  expenseCount: number;
  currencies: CurrencyReport[];
};

/** Spending per currency. Money received and top-ups are not spending. */
export function summarise(expenses: ExpenseRow[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [cur, rows] of splitByCurrency(spendingOnly(expenses))) out[cur] = rows.reduce((s, r) => s + toCents(r.amount), 0);
  return out;
}

export function buildMonthReport(o: {
  ym: YearMonth;
  timezone: string;
  expenses: ArchiveExpense[];
  budgets: BudgetRow[];
  previous: PreviousTotals;
  generatedAt: string;
  preferredCurrency: string;
}): MonthReport {
  const byCur = splitByCurrency(spendingOnly(o.expenses));
  const flowByCur = splitByCurrency(o.expenses);
  const order = [...flowByCur.keys()].sort((a, b) =>
    a === o.preferredCurrency ? -1 : b === o.preferredCurrency ? 1 : (flowByCur.get(b)?.length ?? 0) - (flowByCur.get(a)?.length ?? 0),
  );
  // A budget in a currency with no spending still deserves a line.
  for (const b of o.budgets) if (!byCur.has(b.currency) && !order.includes(b.currency)) order.push(b.currency);

  const currencies: CurrencyReport[] = order.map((currency) => {
    const rows = byCur.get(currency) ?? [];
    const flow = moneyFlow(flowByCur.get(currency) ?? []);
    const cents = rows.map((r) => ({ r, c: toCents(r.amount) }));
    const total = cents.reduce((s, x) => s + x.c, 0);
    const max = cents.reduce<(typeof cents)[number] | null>((m, x) => (!m || x.c > m.c ? x : m), null);
    const min = cents.reduce<(typeof cents)[number] | null>((m, x) => (!m || x.c < m.c ? x : m), null);
    const prevKeys = [1, 2, 3].map((n) => monthKey(addMonths(o.ym, -n)));
    const previous = prevKeys.map((key, i) => {
      const t = o.previous[key]?.[currency];
      const totalCents = t === undefined ? null : t;
      const next = i === 0 ? total : (o.previous[prevKeys[i - 1]]?.[currency] ?? null);
      const changePercent = totalCents !== null && totalCents > 0 && next !== null ? Math.round(((next - totalCents) / totalCents) * 100) : null;
      return { period: key, totalCents, changePercent };
    });
    return {
      currency,
      totalCents: total,
      receivedCents: flow.receivedCents,
      toppedUpCents: flow.toppedUpCents,
      count: rows.length,
      averageCents: rows.length ? Math.round(total / rows.length) : 0,
      highest: max ? { merchant: max.r.merchant, cents: max.c, date: max.r.transaction_date } : null,
      lowest: min ? { merchant: min.r.merchant, cents: min.c, date: min.r.transaction_date } : null,
      byCategory: spendByCategory(rows),
      byMethod: spendByPaymentMethod(rows),
      topMerchants: topMerchants(rows, 5),
      daily: spendByDay(rows, o.ym, o.timezone),
      budgets: o.budgets
        .filter((b) => b.currency === currency)
        .map((b) => ({ category: b.category, ...budgetProgress(b, rows) })),
      previous,
    };
  });

  return {
    period: monthKey(o.ym),
    label: `${MONTH_NAMES[o.ym.month - 1]} ${o.ym.year}`,
    timezone: o.timezone,
    generatedAt: o.generatedAt,
    expenseCount: o.expenses.length,
    currencies,
  };
}
