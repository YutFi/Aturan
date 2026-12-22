/**
 * Money health score, 0 to 100, built only from what Aturan already knows. Each factor scores itself
 * 0 to 100 and is left out when there is nothing to judge (no budget set, no money received logged),
 * so a new account is never marked down for what it has not told us yet.
 */

import { addMonths, currentYearMonth, dayKeyOf, daysInMonth, partsInZone } from "@/lib/dates";
import { toCents } from "@/lib/money";
import { inMonth, moneyFlow, totalCents, type BudgetRow, type ExpenseRow } from "@/lib/stats";

export type HealthInput = {
  /** Money received and spent this month, in the main currency, in cents. */
  receivedCents: number;
  spentCents: number;
  /** Spending in the same days of last month, in cents (0 when there is no last-month data). */
  prevSoFarCents: number;
  /** The overall monthly budget, if one is set. */
  budgetCents: number | null;
  dayOfMonth: number;
  daysInMonth: number;
  /** How many of the last 14 days have at least one entry. */
  activeDaysLast14: number;
};

export type HealthFactor = {
  id: "saving" | "budget" | "trend" | "habit";
  label: string;
  /** 0 to 100. */
  score: number;
  weight: number;
  detail: string;
  tip: string;
};

export type HealthResult = {
  /** Null when there is not enough to say anything yet. */
  score: number | null;
  band: "great" | "good" | "fair" | "low" | "none";
  title: string;
  factors: HealthFactor[];
  /** What would help most: the weakest factor's tip. */
  nextStep: string | null;
};

const clamp = (n: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, n));
const pct = (n: number) => `${Math.round(n)}%`;

export function computeHealth(i: HealthInput): HealthResult {
  const factors: HealthFactor[] = [];

  if (i.receivedCents > 0) {
    const rate = (i.receivedCents - i.spentCents) / i.receivedCents;
    // Keeping a fifth of what comes in is a full score; spending more than comes in scores zero.
    factors.push({
      id: "saving", label: "Money kept", weight: 35, score: clamp((rate / 0.2) * 100),
      detail: rate >= 0 ? `You kept ${pct(rate * 100)} of what came in this month.` : `You spent ${pct(-rate * 100)} more than came in this month.`,
      tip: "Try to keep about a fifth of what comes in. Set aside a fixed amount the day money arrives.",
    });
  }

  if (i.budgetCents && i.budgetCents > 0) {
    const used = (i.spentCents / i.budgetCents) * 100;
    const elapsed = (i.dayOfMonth / i.daysInMonth) * 100;
    // On pace or under: full marks. Each point ahead of pace costs; past 100% of the budget it falls fast.
    const ahead = used - elapsed;
    const score = used > 100 ? clamp(30 - (used - 100) * 1.5) : clamp(100 - Math.max(0, ahead) * 1.6);
    factors.push({
      id: "budget", label: "Budget pace", weight: 30, score,
      detail: used > 100 ? `You are ${pct(used - 100)} over your monthly budget.` : `You have used ${pct(used)} of your budget, ${pct(elapsed)} of the month is gone.`,
      tip: "Check which category is running ahead on Budgets and trim it for the rest of the month.",
    });
  }

  if (i.prevSoFarCents > 0) {
    const change = ((i.spentCents - i.prevSoFarCents) / i.prevSoFarCents) * 100;
    factors.push({
      id: "trend", label: "Against last month", weight: 20, score: change <= 0 ? 100 : clamp(100 - change * 1.4),
      detail: change <= 0 ? `Spending is ${pct(-change)} lower than this time last month.` : `Spending is ${pct(change)} higher than this time last month.`,
      tip: "Look at the biggest category change on Analytics to see what grew.",
    });
  }

  const window = Math.min(14, Math.max(1, i.dayOfMonth));
  factors.push({
    id: "habit", label: "Tracking habit", weight: 15, score: clamp((i.activeDaysLast14 / Math.min(window, 7)) * 100),
    detail: `${i.activeDaysLast14} of the last 14 days have something logged.`,
    tip: "Turn on AutoTrack in Setup so payments are logged without any effort.",
  });

  // The habit factor is always there, so a score needs at least one real factor besides it.
  if (factors.length < 2) {
    return { score: null, band: "none", title: "Not enough yet", factors, nextStep: "Log some money received and set a monthly budget to get your score." };
  }

  const totalWeight = factors.reduce((s, f) => s + f.weight, 0);
  const score = Math.round(factors.reduce((s, f) => s + f.score * f.weight, 0) / totalWeight);
  const band = score >= 80 ? "great" : score >= 60 ? "good" : score >= 40 ? "fair" : "low";
  const title = { great: "Looking great", good: "On a good track", fair: "Room to improve", low: "Needs attention" }[band];
  const weakest = [...factors].sort((a, b) => a.score - b.score)[0];
  return { score, band, title, factors, nextStep: weakest && weakest.score < 80 ? weakest.tip : null };
}

/**
 * Gathers the numbers the score needs from the person's rows. `entries` is everything (money in and
 * out), `rows` is spending only. Only the main currency is looked at, so currencies are never mixed.
 */
export function healthInputFor(args: { entries: ExpenseRow[]; rows: ExpenseRow[]; budgets: BudgetRow[]; currency: string; timeZone: string; now: number }): HealthInput {
  const { entries, rows, budgets, currency, timeZone, now } = args;
  const ym = currentYearMonth(now, timeZone);
  const day = partsInZone(now, timeZone).day;
  const inCur = <T extends ExpenseRow>(list: T[]) => list.filter((r) => r.currency === currency);
  const flow = moneyFlow(inCur(inMonth(entries, ym, timeZone)));
  const prevSoFar = inCur(inMonth(rows, addMonths(ym, -1), timeZone)).filter((r) => partsInZone(r.transaction_date, timeZone).day <= day);
  const overall = budgets.find((b) => b.category === "Overall" && b.currency === currency);
  const active = new Set<string>();
  for (const e of entries) active.add(dayKeyOf(e.transaction_date, timeZone));
  let activeDaysLast14 = 0;
  for (let n = 0; n < 14; n++) if (active.has(dayKeyOf(now - n * 86_400_000, timeZone))) activeDaysLast14++;
  return {
    receivedCents: flow.receivedCents,
    spentCents: totalCents(inCur(inMonth(rows, ym, timeZone))),
    prevSoFarCents: totalCents(prevSoFar),
    budgetCents: overall ? toCents(overall.amount) : null,
    dayOfMonth: day,
    daysInMonth: daysInMonth(ym),
    activeDaysLast14,
  };
}
