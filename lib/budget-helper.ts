/**
 * Budget helper: suggests a monthly budget from the last full months of spending, and tells you
 * mid-month when a budget is on course to be overspent.
 *
 * Pure and deterministic, using only the rows already in the app (no AI, no outside service). Callers
 * pass spending-only rows in one currency, like the rest of the stats code.
 */
import { CATEGORIES } from "@/lib/categories";
import { addMonths, daysInMonth, monthKey, monthKeyOf, partsInZone, type YearMonth } from "@/lib/dates";
import { toCents } from "@/lib/money";
import { budgetProgress, type BudgetRow, type ExpenseRow } from "@/lib/stats";

/** How many finished months a suggestion looks back over. */
export const HISTORY_MONTHS = 3;
/** Projections from the first few days of a month are guesses, so wait a little before warning. */
export const MIN_DAYS_FOR_PACE = 5;
/** A projection that lands just over the line does not nag: it has to pass the budget by this much. */
export const PACE_CUSHION = 1.05;
/** Typical monthly spending below this is noise, not worth a budget. */
const MIN_SUGGESTION_CENTS = 2000;
/** An existing limit this far under (or over) the typical month is called tight (or roomy). */
const TIGHT_BELOW = 0.9;
const ROOMY_ABOVE = 1.5;

export type SuggestionKind = "new" | "tight" | "fits" | "roomy";

export type BudgetSuggestion = {
  category: string;
  /** The suggested limit, rounded up to a tidy number. */
  suggestedCents: number;
  /** The typical month it is based on, before rounding. */
  typicalCents: number;
  /** Each counted month, oldest first, so the card can show the range. */
  monthlyCents: number[];
  /** Your current limit for this category, or null if there is none. */
  existingCents: number | null;
  /** The id of that budget, so a button can update exactly it. */
  existingId: string | null;
  kind: SuggestionKind;
};

export type SuggestionResult = {
  /** Finished months with any spending that the suggestions are based on (0 to 3). */
  months: number;
  suggestions: BudgetSuggestion[];
};

function categoryOf(r: ExpenseRow): string {
  return (CATEGORIES as readonly string[]).includes(r.category) ? r.category : "Other";
}

/** The middle value (the average of the two middle ones for an even count). Ignores one-off spikes. */
function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

/** Rounds a limit up to a tidy number: RM10 steps under RM200, RM50 steps under RM2,000, RM100 above. */
export function roundBudgetUp(cents: number): number {
  const ringgit = cents / 100;
  const step = ringgit < 200 ? 10 : ringgit < 2000 ? 50 : 100;
  return Math.ceil(ringgit / step) * step * 100;
}

/**
 * The finished months before `month` that count as history: up to HISTORY_MONTHS, starting from the
 * first one that has any spending. A month with no spending before that point is not "a month of
 * zero spend", it is a month before the person used Aturan.
 */
function historyMonths(rows: ExpenseRow[], month: YearMonth, timeZone: string): { key: string; ym: YearMonth }[] {
  const window = Array.from({ length: HISTORY_MONTHS }, (_, i) => addMonths(month, -(HISTORY_MONTHS - i)));
  const withSpending = new Set(rows.map((r) => monthKeyOf(r.transaction_date, timeZone)));
  const first = window.findIndex((ym) => withSpending.has(monthKey(ym)));
  return first === -1 ? [] : window.slice(first).map((ym) => ({ key: monthKey(ym), ym }));
}

export type SuggestInput = {
  timeZone: string;
  /** The current month. It is never counted: a month still running would pull the suggestion down. */
  month: YearMonth;
  /** Spending rows in one currency, any months. */
  rows: ExpenseRow[];
  /** Existing budgets in that same currency. */
  budgets: BudgetRow[];
};

/**
 * One suggestion per category (plus "Overall") from the typical month: the middle of up to the last three
 * finished months. The middle rather than the average, so one big one-off purchase does not inflate it.
 */
export function suggestBudgets(input: SuggestInput): SuggestionResult {
  const { timeZone, month, rows, budgets } = input;
  const months = historyMonths(rows, month, timeZone);
  if (months.length === 0) return { months: 0, suggestions: [] };

  const perMonth = new Map<string, Map<string, number>>(); // monthKey -> category -> cents
  for (const m of months) perMonth.set(m.key, new Map());
  for (const r of rows) {
    const bucket = perMonth.get(monthKeyOf(r.transaction_date, timeZone));
    if (!bucket) continue;
    const cat = categoryOf(r);
    bucket.set(cat, (bucket.get(cat) ?? 0) + toCents(r.amount));
  }

  const monthlyFor = (category: string) =>
    months.map((m) => {
      const bucket = perMonth.get(m.key) as Map<string, number>;
      if (category === "Overall") return [...bucket.values()].reduce((a, b) => a + b, 0);
      return bucket.get(category) ?? 0;
    });

  const cats = new Set<string>(["Overall"]);
  for (const bucket of perMonth.values()) for (const c of bucket.keys()) cats.add(c);

  const suggestions: BudgetSuggestion[] = [];
  for (const category of cats) {
    const monthlyCents = monthlyFor(category);
    const typicalCents = median(monthlyCents);
    if (typicalCents < MIN_SUGGESTION_CENTS) continue;
    const existing = budgets.find((b) => b.category === category && b.period === "monthly");
    const existingCents = existing ? toCents(existing.amount) : null;
    const suggestedCents = roundBudgetUp(typicalCents);
    let kind: SuggestionKind = "new";
    if (existingCents !== null) {
      kind = existingCents < typicalCents * TIGHT_BELOW ? "tight" : existingCents > typicalCents * ROOMY_ABOVE ? "roomy" : "fits";
    }
    suggestions.push({ category, suggestedCents, typicalCents, monthlyCents, existingCents, existingId: existing?.id ?? null, kind });
  }
  // Overall first, then the biggest categories.
  suggestions.sort((a, b) => (a.category === "Overall" ? -1 : b.category === "Overall" ? 1 : b.typicalCents - a.typicalCents));
  return { months: months.length, suggestions };
}

export type BudgetPace = {
  /** Where the month is heading: spent so far plus what the rest of the month usually costs. */
  projectedCents: number;
  /** How far past the budget that lands, or 0. */
  overByCents: number;
  /** True when the projection passes the budget by more than the small cushion. */
  willExceed: boolean;
  /** "history" uses your last months; "linear" just extends this month's daily average. */
  basis: "history" | "linear";
};

export type PaceInput = {
  budget: BudgetRow;
  /** This month's spending rows, in the budget's currency. */
  monthRows: ExpenseRow[];
  /** Spending rows from earlier months (any months, the current one is ignored), same currency. */
  historyRows?: ExpenseRow[];
  month: YearMonth;
  /** Today's day of the month. */
  today: number;
  timeZone: string;
};

/**
 * Whether a budget is on course to be overspent. Returns null when it is too early in the month to say,
 * or the budget is already used up (that has its own message).
 *
 * With at least two earlier months it adds what the rest of the month usually costs to what is spent so
 * far, so a rent paid on the 1st does not get multiplied by thirty. Without history it extends the
 * daily average.
 */
export function budgetPace(input: PaceInput): BudgetPace | null {
  const { budget, monthRows, historyRows = [], month, today, timeZone } = input;
  const progress = budgetProgress(budget, monthRows);
  if (progress.budgetCents <= 0 || progress.exceeded || today < MIN_DAYS_FOR_PACE) return null;

  const monthDays = daysInMonth(month);
  const months = historyMonths(historyRows, month, timeZone);
  const counts = (r: ExpenseRow) =>
    r.currency === budget.currency && (budget.category === "Overall" || categoryOf(r) === budget.category);

  let projectedCents: number;
  let basis: BudgetPace["basis"];
  if (months.length >= 2) {
    // What each earlier month spent after this day of the month.
    const after = new Map<string, number>(months.map((m) => [m.key, 0]));
    for (const r of historyRows) {
      const key = monthKeyOf(r.transaction_date, timeZone);
      if (!after.has(key) || !counts(r)) continue;
      if (partsInZone(r.transaction_date, timeZone).day > today) after.set(key, (after.get(key) as number) + toCents(r.amount));
    }
    projectedCents = progress.spentCents + median([...after.values()]);
    basis = "history";
  } else {
    projectedCents = Math.round((progress.spentCents / today) * monthDays);
    basis = "linear";
  }
  const willExceed = projectedCents > progress.budgetCents * PACE_CUSHION;
  return { projectedCents, overByCents: Math.max(0, projectedCents - progress.budgetCents), willExceed, basis };
}
