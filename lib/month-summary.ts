/**
 * Month summary: a few plain sentences about where the money went.
 *
 * Pure and deterministic. Uses the same inputs and the same like-for-like rule as lib/insights.ts
 * (while a month is running, its first N days are compared with the first N days of last month).
 * Callers pass spending rows that are already in one currency.
 */
import { addMonths, monthLabel, partsInZone, type YearMonth } from "@/lib/dates";
import { formatMoney, percentChange } from "@/lib/money";
import { compareMonths, spendByCategory, totalCents, type ExpenseRow } from "@/lib/stats";

export type MonthSummaryInput = {
  currency: string;
  timeZone: string;
  month: YearMonth;
  monthRows: ExpenseRow[];
  prevRows: ExpenseRow[];
  /** Today's day of the month when `month` is the current month, otherwise null (a finished month). */
  today: number | null;
};

export type MonthSummary = {
  /** One short line, e.g. "You've spent RM 1,240.00 so far this month." */
  headline: string;
  /** Where it went, e.g. "Most of it went to Food & Drink (RM 420.00, 34%), then Transport and Groceries." */
  where: string;
  /** How it compares with last month, or null when there is nothing to compare with. */
  compare: string | null;
  /** "up", "down" or "same"; null when there is no comparison. Lets the card pick a colour. */
  trend: "up" | "down" | "same" | null;
  /** The top categories, biggest first, for the small bars under the text. */
  top: Array<{ category: string; cents: number; percent: number }>;
};

/** A change smaller than this is "about the same". Matches the smart insights. */
const SAME_PERCENT = 10;
const TOP_COUNT = 3;

function names(list: string[]) {
  if (list.length <= 1) return list[0] ?? "";
  return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

export function buildMonthSummary(input: MonthSummaryInput): MonthSummary | null {
  const { currency, timeZone, month, monthRows, prevRows, today } = input;
  if (monthRows.length === 0) return null;

  const total = totalCents(monthRows);
  const count = monthRows.length;
  const when = today === null ? `in ${monthLabel(month)}` : "so far this month";
  const headline = `You've spent ${formatMoney(total, currency)} ${when}, across ${count} purchase${count === 1 ? "" : "s"}.`;

  const slices = spendByCategory(monthRows);
  const top = slices.slice(0, TOP_COUNT).map((s) => ({ category: s.label, cents: s.cents, percent: Math.round(s.share * 100) }));
  const lead = top[0];
  const rest = top.slice(1).map((t) => t.category);
  const where = slices.length === 1
    ? `All of it went to ${lead.category}.`
    : `Most of it went to ${lead.category} (${formatMoney(lead.cents, currency)}, ${lead.percent}%)${rest.length ? `, then ${names(rest)}` : ""}.`;

  let compare: string | null = null;
  let trend: MonthSummary["trend"] = null;
  if (prevRows.length > 0) {
    const prev = addMonths(month, -1);
    const comparable = today === null ? prevRows : prevRows.filter((r) => partsInZone(r.transaction_date, timeZone).day <= today);
    const prevTotal = totalCents(comparable);
    const change = percentChange(total, prevTotal);
    const since = today === null ? `in ${monthLabel(prev)}` : "at this point last month";
    if (change === null) {
      // Nothing was spent in the comparable stretch of last month, so a percentage means nothing.
      compare = null;
    } else if (Math.abs(change) < SAME_PERCENT) {
      trend = "same";
      compare = `That's about the same as ${since} (${formatMoney(prevTotal, currency)}).`;
    } else {
      trend = change > 0 ? "up" : "down";
      const diff = formatMoney(Math.abs(total - prevTotal), currency);
      // The category that moved the total the most, in the same direction as the total.
      const driver = compareMonths(monthRows, comparable).categories
        .find((c) => (trend === "up" ? c.deltaCents > 0 : c.deltaCents < 0));
      const because = driver ? ` Mostly because of ${driver.category}.` : "";
      compare = `That's ${Math.abs(change)}% ${trend === "up" ? "more" : "less"} than ${since}: ${diff} ${trend === "up" ? "more" : "less"} than the ${formatMoney(prevTotal, currency)} you'd spent.${because}`;
    }
  }

  return { headline, where, compare, trend, top };
}
