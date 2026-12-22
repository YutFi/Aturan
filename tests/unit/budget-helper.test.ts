import { describe, expect, it } from "vitest";
import { budgetPace, roundBudgetUp, suggestBudgets } from "@/lib/budget-helper";
import { buildInsights } from "@/lib/insights";
import type { BudgetRow, ExpenseRow } from "@/lib/stats";

// Synthetic data only. "Now" is mid-December 2026; the three finished months are Sep, Oct and Nov.
const TZ = "Asia/Kuala_Lumpur";
const DEC = { year: 2026, month: 12 };
let n = 0;
function row(amount: string, category: string, month: number, day: number, extra: Partial<ExpenseRow> = {}): ExpenseRow {
  const iso = new Date(Date.UTC(2026, month - 1, day, 4)).toISOString();
  return { id: `r${n++}`, amount, currency: "MYR", merchant: "Demo Shop", category, payment_method: "Card", source: "Test", transaction_date: iso, ...extra };
}
const budget = (category: string, amount: string): BudgetRow => ({ id: `b-${category}`, category, amount, currency: "MYR", period: "monthly" });
const plain = (s: string) => s.replace(/\u00a0/g, " ");
const find = (list: ReturnType<typeof suggestBudgets>["suggestions"], category: string) => list.find((s) => s.category === category);

describe("roundBudgetUp", () => {
  it("rounds up to a tidy number", () => {
    expect(roundBudgetUp(8_300)).toBe(9_000); // RM83 -> RM90
    expect(roundBudgetUp(9_000)).toBe(9_000); // already tidy
    expect(roundBudgetUp(45_100)).toBe(50_000); // RM451 -> RM500
    expect(roundBudgetUp(212_000)).toBe(220_000); // RM2,120 -> RM2,200
  });
});

describe("suggestBudgets", () => {
  const rows = [
    // Food: RM300, RM380, RM340 -> middle is RM340 -> RM350
    row("300.00", "Food & Drink", 9, 3), row("380.00", "Food & Drink", 10, 4), row("340.00", "Food & Drink", 11, 5),
    // Transport: RM100, RM120, RM110 -> RM110 -> RM110
    row("100.00", "Transport", 9, 3), row("120.00", "Transport", 10, 4), row("110.00", "Transport", 11, 5),
    // Shopping: one RM900 splurge in Oct only. The middle month is RM0, so no suggestion.
    row("900.00", "Shopping", 10, 9),
    // Tiny: RM8 a month is noise.
    row("8.00", "Other", 9, 1), row("8.00", "Other", 10, 1), row("8.00", "Other", 11, 1),
    // Dec is still running and must not count.
    row("5000.00", "Food & Drink", 12, 2),
  ];

  it("suggests from the typical (middle) month of the last three, rounded up", () => {
    const out = suggestBudgets({ timeZone: TZ, month: DEC, rows, budgets: [] });
    expect(out.months).toBe(3);
    expect(find(out.suggestions, "Food & Drink")).toMatchObject({ typicalCents: 34_000, suggestedCents: 35_000, kind: "new", monthlyCents: [30_000, 38_000, 34_000] });
    expect(find(out.suggestions, "Transport")?.suggestedCents).toBe(11_000);
  });

  it("ignores one-off splurges, tiny categories and the current month", () => {
    const out = suggestBudgets({ timeZone: TZ, month: DEC, rows, budgets: [] });
    expect(find(out.suggestions, "Shopping")).toBeUndefined();
    expect(find(out.suggestions, "Other")).toBeUndefined();
  });

  it("suggests an overall budget from the monthly totals, not the sum of the categories", () => {
    const out = suggestBudgets({ timeZone: TZ, month: DEC, rows, budgets: [] });
    // Sep 408, Oct 1,408 (with the splurge), Nov 458 -> middle RM458 -> RM500.
    expect(out.suggestions[0]).toMatchObject({ category: "Overall", typicalCents: 45_800, suggestedCents: 50_000 });
  });

  it("compares with the limit you already have", () => {
    const budgets = [budget("Food & Drink", "200.00"), budget("Transport", "115.00"), budget("Overall", "2000.00")];
    const out = suggestBudgets({ timeZone: TZ, month: DEC, rows, budgets });
    expect(find(out.suggestions, "Food & Drink")?.kind).toBe("tight");
    expect(find(out.suggestions, "Transport")?.kind).toBe("fits");
    expect(find(out.suggestions, "Overall")?.kind).toBe("roomy");
    expect(find(out.suggestions, "Food & Drink")?.existingCents).toBe(20_000);
  });

  it("uses fewer months for a newer user, without counting months before they started", () => {
    const newer = [row("200.00", "Groceries", 10, 5), row("260.00", "Groceries", 11, 5)];
    const out = suggestBudgets({ timeZone: TZ, month: DEC, rows: newer, budgets: [] });
    expect(out.months).toBe(2); // Sep had no spending at all: before they used Aturan
    expect(find(out.suggestions, "Groceries")?.typicalCents).toBe(23_000);
  });

  it("says nothing when there is no finished month yet", () => {
    expect(suggestBudgets({ timeZone: TZ, month: DEC, rows: [row("50.00", "Food & Drink", 12, 2)], budgets: [] })).toEqual({ months: 0, suggestions: [] });
    expect(suggestBudgets({ timeZone: TZ, month: DEC, rows: [], budgets: [] })).toEqual({ months: 0, suggestions: [] });
  });

  it("counts unknown categories as Other", () => {
    const odd = [row("100.00", "Mystery", 10, 1), row("100.00", "Mystery", 11, 1)];
    expect(find(suggestBudgets({ timeZone: TZ, month: DEC, rows: odd, budgets: [] }).suggestions, "Other")?.suggestedCents).toBe(10_000);
  });
});

describe("budgetPace", () => {
  // Earlier months: a RM150 bill on the 1st, then RM120 more later in the month.
  const history = [9, 10, 11].flatMap((m) => [row("150.00", "Bills & Utilities", m, 1), row("120.00", "Bills & Utilities", m, 20)]);
  const b = budget("Bills & Utilities", "300.00");

  it("does not multiply a front-loaded bill by the rest of the month", () => {
    // By the 10th: only the RM150 bill. A straight line would say RM465. History says RM150 + the usual RM120.
    const monthRows = [row("150.00", "Bills & Utilities", 12, 1)];
    const pace = budgetPace({ budget: b, monthRows, historyRows: history, month: DEC, today: 10, timeZone: TZ });
    expect(pace).toMatchObject({ basis: "history", projectedCents: 27_000, willExceed: false, overByCents: 0 });
    const linear = budgetPace({ budget: b, monthRows, month: DEC, today: 10, timeZone: TZ });
    expect(linear).toMatchObject({ basis: "linear", projectedCents: 46_500, willExceed: true });
  });

  it("warns when this month is running ahead of a usual month", () => {
    const monthRows = [row("150.00", "Bills & Utilities", 12, 1), row("80.00", "Bills & Utilities", 12, 8)];
    const pace = budgetPace({ budget: b, monthRows, historyRows: history, month: DEC, today: 10, timeZone: TZ });
    expect(pace).toMatchObject({ basis: "history", projectedCents: 35_000, overByCents: 5_000, willExceed: true });
  });

  it("stays quiet for a projection only just over the line (the cushion)", () => {
    const pace = budgetPace({ budget: budget("Transport", "100.00"), monthRows: [row("33.00", "Transport", 12, 5)], month: DEC, today: 10, timeZone: TZ });
    // 33 / 10 * 31 = 102.3, within 5% of RM100
    expect(pace).toMatchObject({ projectedCents: 10_230, willExceed: false });
  });

  it("is quiet too early in the month, and once the budget is already used up", () => {
    const monthRows = [row("90.00", "Transport", 12, 2)];
    expect(budgetPace({ budget: budget("Transport", "100.00"), monthRows, month: DEC, today: 4, timeZone: TZ })).toBeNull();
    expect(budgetPace({ budget: budget("Transport", "50.00"), monthRows, month: DEC, today: 12, timeZone: TZ })).toBeNull();
  });

  it("falls back to the daily average with only one earlier month", () => {
    const oneMonth = [row("100.00", "Transport", 11, 20)];
    const pace = budgetPace({ budget: budget("Transport", "100.00"), monthRows: [row("60.00", "Transport", 12, 3)], historyRows: oneMonth, month: DEC, today: 10, timeZone: TZ });
    expect(pace?.basis).toBe("linear");
  });

  it("only counts the budget's own category, and Overall counts everything", () => {
    const monthRows = [row("150.00", "Bills & Utilities", 12, 1), row("80.00", "Food & Drink", 12, 5)];
    const overall = budgetPace({ budget: budget("Overall", "5000.00"), monthRows, historyRows: history, month: DEC, today: 10, timeZone: TZ });
    expect(overall?.projectedCents).toBe(23_000 + 12_000); // RM230 so far + the usual RM120 for the rest of the month
    const food = budgetPace({ budget: budget("Food & Drink", "500.00"), monthRows, historyRows: history, month: DEC, today: 10, timeZone: TZ });
    expect(food?.projectedCents).toBe(8_000); // no food in earlier months, so nothing more expected
  });
});

describe("insights use the usual rest-of-month when history is given", () => {
  const history = [9, 10, 11].flatMap((m) => [row("150.00", "Bills & Utilities", m, 1), row("120.00", "Bills & Utilities", m, 20)]);
  const base = { currency: "MYR", timeZone: TZ, month: DEC, prevRows: [], budgets: [budget("Bills & Utilities", "300.00")], today: 10 };

  it("does not warn about a rent-style bill that is already paid", () => {
    const out = buildInsights({ ...base, monthRows: [row("150.00", "Bills & Utilities", 12, 1)], historyRows: history });
    expect(out.map((i) => i.kind)).not.toContain("budget-pace");
  });

  it("warns, and says it went by your last months", () => {
    const out = buildInsights({ ...base, monthRows: [row("150.00", "Bills & Utilities", 12, 1), row("80.00", "Bills & Utilities", 12, 8)], historyRows: history });
    const pace = out.find((i) => i.kind === "budget-pace");
    expect(plain(pace?.text ?? "")).toBe("Going by your last few months, you'll spend about RM 350.00 this month, around RM 50.00 more than your budget.");
  });
});
