import { describe, expect, it } from "vitest";
import { buildMonthSummary, type MonthSummary, type MonthSummaryInput } from "@/lib/month-summary";
import type { ExpenseRow } from "@/lib/stats";

// Synthetic data only.
const TZ = "Asia/Kuala_Lumpur";
const DEC = { year: 2026, month: 12 };
let n = 0;
function row(amount: string, category: string, month: number, day: number): ExpenseRow {
  const iso = new Date(Date.UTC(2026, month - 1, day, 4)).toISOString();
  return { id: `r${n++}`, amount, currency: "MYR", merchant: "Demo Shop", category, payment_method: "Card", source: "Test", transaction_date: iso };
}
/** Money uses a non-breaking space after "RM"; tests compare plain text. */
function run(partial: Partial<MonthSummaryInput>): MonthSummary | null {
  const s = buildMonthSummary({ currency: "MYR", timeZone: TZ, month: DEC, monthRows: [], prevRows: [], today: 15, ...partial });
  if (!s) return s;
  const clean = (t: string) => t.replace(/\u00a0/g, " ");
  return { ...s, headline: clean(s.headline), where: clean(s.where), compare: s.compare && clean(s.compare) };
}

describe("month summary", () => {
  it("is empty when there is no spending", () => {
    expect(run({})).toBeNull();
    expect(run({ prevRows: [row("50.00", "Transport", 11, 3)] })).toBeNull();
  });

  it("names the total, the purchase count and the top three categories", () => {
    const monthRows = [
      row("400.00", "Food & Drink", 12, 2), row("20.00", "Food & Drink", 12, 3),
      row("300.00", "Transport", 12, 4), row("200.00", "Groceries", 12, 5), row("80.00", "Shopping", 12, 6),
    ];
    const s = run({ monthRows })!;
    expect(s.headline).toBe("You've spent RM 1,000.00 so far this month, across 5 purchases.");
    expect(s.where).toBe("Most of it went to Food & Drink (RM 420.00, 42%), then Transport and Groceries.");
    expect(s.top.map((t) => [t.category, t.percent])).toEqual([["Food & Drink", 42], ["Transport", 30], ["Groceries", 20]]);
    expect(s.compare).toBeNull();
    expect(s.trend).toBeNull();
  });

  it("handles one purchase and one category", () => {
    const s = run({ monthRows: [row("12.50", "Fuel", 12, 2)] })!;
    expect(s.headline).toBe("You've spent RM 12.50 so far this month, across 1 purchase.");
    expect(s.where).toBe("All of it went to Fuel.");
  });

  it("handles two categories without a dangling list", () => {
    const s = run({ monthRows: [row("30.00", "Fuel", 12, 2), row("10.00", "Food & Drink", 12, 2)] })!;
    expect(s.where).toBe("Most of it went to Fuel (RM 30.00, 75%), then Food & Drink.");
  });

  it("breaks ties between categories alphabetically so the text is stable", () => {
    const s = run({ monthRows: [row("10.00", "Transport", 12, 2), row("10.00", "Fuel", 12, 2)] })!;
    expect(s.top.map((t) => t.category)).toEqual(["Fuel", "Transport"]);
  });

  it("compares like for like while the month is running and says what drove the rise", () => {
    // Last month by the 10th: RM100 food + RM50 transport. The RM500 dinner on the 25th must not count yet.
    const prevRows = [row("100.00", "Food & Drink", 11, 5), row("50.00", "Transport", 11, 6), row("500.00", "Food & Drink", 11, 25)];
    const monthRows = [row("250.00", "Food & Drink", 12, 3), row("50.00", "Transport", 12, 4)];
    const s = run({ monthRows, prevRows, today: 10 })!;
    expect(s.trend).toBe("up");
    expect(s.compare).toBe("That's 100% more than at this point last month: RM 150.00 more than the RM 150.00 you'd spent. Mostly because of Food & Drink.");
  });

  it("compares whole months for a finished month and names it", () => {
    const prevRows = [row("200.00", "Shopping", 11, 5), row("100.00", "Transport", 11, 25)];
    const monthRows = [row("100.00", "Shopping", 12, 3), row("100.00", "Transport", 12, 4)];
    const s = run({ monthRows, prevRows, today: null })!;
    expect(s.headline).toContain("in Dec");
    expect(s.trend).toBe("down");
    expect(s.compare).toBe("That's 33% less than in Nov: RM 100.00 less than the RM 300.00 you'd spent. Mostly because of Shopping.");
  });

  it("calls a small change about the same", () => {
    const s = run({ monthRows: [row("105.00", "Food & Drink", 12, 2)], prevRows: [row("100.00", "Food & Drink", 11, 2)] })!;
    expect(s.trend).toBe("same");
    expect(s.compare).toBe("That's about the same as at this point last month (RM 100.00).");
  });

  it("skips the comparison when last month had nothing in the same stretch", () => {
    // Last month's only purchase was on the 20th, after today (the 5th), so there is nothing to compare with yet.
    const s = run({ monthRows: [row("40.00", "Fuel", 12, 2)], prevRows: [row("80.00", "Fuel", 11, 20)], today: 5 })!;
    expect(s.compare).toBeNull();
    expect(s.trend).toBeNull();
  });

  it("puts unknown categories under Other", () => {
    const s = run({ monthRows: [row("10.00", "Made Up", 12, 2)] })!;
    expect(s.where).toBe("All of it went to Other.");
  });

  it("works for other currencies", () => {
    const s = run({ currency: "USD", monthRows: [{ ...row("10.00", "Fuel", 12, 2), currency: "USD" }] })!;
    expect(s.headline).toContain("US$");
  });
});
