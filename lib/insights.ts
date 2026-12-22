/**
 * Smart insights: short, friendly sentences about a month of spending.
 *
 * Pure and deterministic, so it is easy to test. Callers pass rows that are already spending only and
 * already in one currency. When the month is still running, comparisons are like for like: the first
 * N days of this month against the first N days of last month, so the 3rd of the month is never
 * compared with a whole previous month.
 */
import { budgetPace } from "@/lib/budget-helper";
import { addMonths, daysInMonth, monthLabel, partsInZone, type YearMonth } from "@/lib/dates";
import { formatMoney, percentChange } from "@/lib/money";
import { budgetProgress, compareMonths, spendByCategory, totalCents, type BudgetRow, type ExpenseRow } from "@/lib/stats";

export type InsightTone = "good" | "warn" | "bad" | "info";

export type InsightKind =
  | "budget-over"
  | "budget-near"
  | "budget-pace"
  | "budgets-ok"
  | "category-up"
  | "category-down"
  | "total-up"
  | "total-down"
  | "total-same"
  | "top-category"
  | "first-month";

export type Insight = {
  id: string;
  kind: InsightKind;
  tone: InsightTone;
  title: string;
  text: string;
  /** Set when the insight is about one category, so the card can show its icon. */
  category?: string;
};

export type InsightInput = {
  currency: string;
  timeZone: string;
  month: YearMonth;
  /** This month's spending in `currency`. */
  monthRows: ExpenseRow[];
  /** Last month's spending in `currency`. */
  prevRows: ExpenseRow[];
  budgets: BudgetRow[];
  /**
   * Spending from earlier months in `currency`. Optional: when given, "heading over" warnings go by what the
   * rest of a month usually costs instead of just extending this month's daily average.
   */
  historyRows?: ExpenseRow[];
  /** Today's day of the month when `month` is the current month, otherwise null (a finished month). */
  today: number | null;
};

/** A budget counts as "almost used up" from this share. */
export const NEAR_BUDGET_PERCENT = 80;
/** Category changes smaller than these are noise, not news. */
const MIN_CATEGORY_BASE_CENTS = 2000;
const MIN_CATEGORY_CHANGE_PERCENT = 20;
const MIN_CATEGORY_DELTA_CENTS = 1000;
const MIN_TOTAL_CHANGE_PERCENT = 10;

const ORDER: Record<InsightKind, number> = {
  "budget-over": 0,
  "budget-near": 1,
  "budget-pace": 2,
  "category-up": 3,
  "total-up": 4,
  "category-down": 5,
  "total-down": 6,
  "budgets-ok": 7,
  "top-category": 8,
  "total-same": 9,
  "first-month": 10,
};

function budgetName(category: string) {
  return category === "Overall" ? "monthly budget" : `${category} budget`;
}

function daysLeftText(days: number) {
  if (days <= 0) return "on the last day of the month";
  return `with ${days} day${days === 1 ? "" : "s"} to go`;
}

/** Keeps rows up to and including `day` of their own month. */
function upToDay(rows: ExpenseRow[], day: number, timeZone: string) {
  return rows.filter((r) => partsInZone(r.transaction_date, timeZone).day <= day);
}

function budgetInsights(input: InsightInput, monthDays: number): Insight[] {
  const { currency, monthRows, budgets, today } = input;
  const mine = budgets.filter((b) => b.currency === currency && b.period === "monthly");
  if (mine.length === 0) return [];

  const out: Insight[] = [];
  for (const b of mine) {
    const p = budgetProgress(b, monthRows);
    if (p.budgetCents <= 0) continue;
    const name = budgetName(b.category);
    const category = b.category === "Overall" ? undefined : b.category;
    if (p.exceeded) {
      out.push({
        id: `budget-over:${b.category}`, kind: "budget-over", tone: "bad", category,
        title: `Over your ${name}`,
        text: `You've spent ${formatMoney(p.spentCents, currency)} of your ${formatMoney(p.budgetCents, currency)} ${name}. That's ${formatMoney(-p.remainingCents, currency)} more than planned.`,
      });
      continue;
    }
    if (today === null) continue;
    const daysLeft = monthDays - today;
    if (p.percent >= NEAR_BUDGET_PERCENT) {
      const perDay = daysLeft > 0 ? Math.floor(p.remainingCents / daysLeft) : p.remainingCents;
      out.push({
        id: `budget-near:${b.category}`, kind: "budget-near", tone: "warn", category,
        title: `Almost at your ${name}`,
        text: `You've used ${p.percent}% ${daysLeftText(daysLeft)}. ${formatMoney(p.remainingCents, currency)} is left${daysLeft > 0 ? `, about ${formatMoney(perDay, currency)} a day` : ""}.`,
      });
      continue;
    }
    const pace = budgetPace({ budget: b, monthRows, historyRows: input.historyRows, month: input.month, today, timeZone: input.timeZone });
    if (pace?.willExceed) {
      out.push({
        id: `budget-pace:${b.category}`, kind: "budget-pace", tone: "warn", category,
        title: `Heading over your ${name}`,
        text: pace.basis === "history"
          ? `Going by your last few months, you'll spend about ${formatMoney(pace.projectedCents, currency)} this month, around ${formatMoney(pace.overByCents, currency)} more than your budget.`
          : `At this pace you'll spend about ${formatMoney(pace.projectedCents, currency)} this month, around ${formatMoney(pace.overByCents, currency)} more than your budget.`,
      });
    }
  }
  if (out.length === 0) {
    out.push({
      id: "budgets-ok", kind: "budgets-ok", tone: "good",
      title: mine.length === 1 ? "Your budget is on track" : "All budgets on track",
      text: today === null
        ? `You stayed within ${mine.length === 1 ? "your budget" : `all ${mine.length} budgets`} this month. Well done!`
        : `You're within ${mine.length === 1 ? "your budget" : `all ${mine.length} budgets`} so far. Keep it up!`,
    });
  }
  return out;
}

export function buildInsights(input: InsightInput): Insight[] {
  const { currency, timeZone, month, monthRows, prevRows, today } = input;
  const monthDays = daysInMonth(month);
  const out: Insight[] = [...budgetInsights(input, monthDays)];
  if (monthRows.length === 0) return sortInsights(out);

  const prev = addMonths(month, -1);
  // Like for like while the month is running: the same number of days from last month.
  const prevComparable = today === null ? prevRows : upToDay(prevRows, today, timeZone);
  const since = today === null ? `in ${monthLabel(prev)}` : "at this point last month";
  const thisMonth = today === null ? `in ${monthLabel(month)}` : "so far this month";

  const total = totalCents(monthRows);
  const prevTotal = totalCents(prevComparable);

  if (prevRows.length === 0) {
    out.push({
      id: "first-month", kind: "first-month", tone: "info",
      title: "Your first month here",
      text: "Comparisons with last month will appear once Aturan has a month of history.",
    });
  } else {
    // Biggest move up and biggest move down by category, if either is big enough to matter.
    const moves = compareMonths(monthRows, prevComparable).categories.filter((c) => {
      const pct = percentChange(c.currentCents, c.previousCents);
      return c.previousCents >= MIN_CATEGORY_BASE_CENTS && pct !== null && Math.abs(pct) >= MIN_CATEGORY_CHANGE_PERCENT
        && Math.abs(c.deltaCents) >= MIN_CATEGORY_DELTA_CENTS;
    });
    const up = moves.filter((c) => c.deltaCents > 0).sort((a, b) => b.deltaCents - a.deltaCents)[0];
    const down = moves.filter((c) => c.deltaCents < 0).sort((a, b) => a.deltaCents - b.deltaCents)[0];
    if (up) {
      const pct = percentChange(up.currentCents, up.previousCents) as number;
      out.push({
        id: `category-up:${up.category}`, kind: "category-up", tone: "warn", category: up.category,
        title: `More on ${up.category}`,
        text: `You spent ${pct}% more on ${up.category} than ${since} (${formatMoney(up.currentCents, currency)} vs ${formatMoney(up.previousCents, currency)}).`,
      });
    }
    if (down) {
      const pct = Math.abs(percentChange(down.currentCents, down.previousCents) as number);
      out.push({
        id: `category-down:${down.category}`, kind: "category-down", tone: "good", category: down.category,
        title: `Less on ${down.category}`,
        text: `You spent ${pct}% less on ${down.category} than ${since}. Nice one!`,
      });
    }

    const change = percentChange(total, prevTotal);
    if (change !== null && change >= MIN_TOTAL_CHANGE_PERCENT) {
      out.push({
        id: "total-up", kind: "total-up", tone: "warn",
        title: "Spending is up",
        text: `You've spent ${formatMoney(total, currency)} ${thisMonth}, ${change}% more than ${since}.`,
      });
    } else if (change !== null && change <= -MIN_TOTAL_CHANGE_PERCENT) {
      out.push({
        id: "total-down", kind: "total-down", tone: "good",
        title: "Spending is down",
        text: `You've spent ${formatMoney(total, currency)} ${thisMonth}, ${Math.abs(change)}% less than ${since}. Well done!`,
      });
    } else if (change !== null) {
      out.push({
        id: "total-same", kind: "total-same", tone: "info",
        title: "About the same as last month",
        text: `You've spent ${formatMoney(total, currency)} ${thisMonth}, close to the ${formatMoney(prevTotal, currency)} you'd spent ${since}.`,
      });
    }
  }

  const top = spendByCategory(monthRows)[0];
  if (top) {
    const share = Math.round(top.share * 100);
    out.push({
      id: `top-category:${top.label}`, kind: "top-category", tone: "info", category: top.label,
      title: `Most of your money went to ${top.label}`,
      text: share >= 100
        ? `All of your spending ${thisMonth} was on ${top.label}: ${formatMoney(top.cents, currency)}.`
        : `${share}% of your spending ${thisMonth}, ${formatMoney(top.cents, currency)} in total.`,
    });
  }

  return sortInsights(out);
}

/** Warnings first, then good news, then the rest. Stable for ties. */
export function sortInsights(list: Insight[]): Insight[] {
  return list
    .map((insight, i) => ({ insight, i }))
    .sort((a, b) => ORDER[a.insight.kind] - ORDER[b.insight.kind] || a.i - b.i)
    .map((x) => x.insight);
}
