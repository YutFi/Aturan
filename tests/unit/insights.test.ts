import { describe, expect, it } from "vitest";
import { buildInsights, sortInsights, type Insight, type InsightInput } from "@/lib/insights";
import type { BudgetRow, ExpenseRow } from "@/lib/stats";

// Synthetic data only.
const TZ = "Asia/Kuala_Lumpur";
const DEC = { year: 2026, month: 12 };
let n = 0;
/** Noon in Kuala Lumpur on the given day, so time zones never move a row to another day. */
function row(amount: string, category: string, month: number, day: number, extra: Partial<ExpenseRow> = {}): ExpenseRow {
  const iso = new Date(Date.UTC(2026, month - 1, day, 4)).toISOString();
  return { id: `r${n++}`, amount, currency: "MYR", merchant: "Demo Shop", category, payment_method: "Card", source: "Test", transaction_date: iso, ...extra };
}
function budget(category: string, amount: string, currency = "MYR"): BudgetRow {
  return { id: `b-${category}`, category, amount, currency, period: "monthly" };
}
/** Money is formatted with a non-breaking space after "RM"; tests compare plain text. */
function run(partial: Partial<InsightInput>): Insight[] {
  return buildInsights({ currency: "MYR", timeZone: TZ, month: DEC, monthRows: [], prevRows: [], budgets: [], today: 15, ...partial })
    .map((i) => ({ ...i, title: i.title.replace(/\u00a0/g, " "), text: i.text.replace(/\u00a0/g, " ") }));
}
const kinds = (list: Insight[]) => list.map((i) => i.kind);
const find = (list: Insight[], kind: Insight["kind"]) => list.find((i) => i.kind === kind);

describe("smart insights", () => {
  it("says nothing when there is no spending and no budget", () => {
    expect(run({})).toEqual([]);
  });

  it("welcomes a first month instead of comparing with nothing", () => {
    const out = run({ monthRows: [row("20.00", "Food & Drink", 12, 2)] });
    expect(kinds(out)).toContain("first-month");
    expect(kinds(out)).not.toContain("total-up");
    expect(find(out, "top-category")?.text).toMatch(/All of your spending so far this month was on Food & Drink/);
  });

  it("compares a category like for like while the month is running", () => {
    // Last month: RM100 on food by the 10th, then a big RM500 dinner on the 25th that must not count yet.
    const prevRows = [row("100.00", "Food & Drink", 11, 5), row("500.00", "Food & Drink", 11, 25)];
    const monthRows = [row("130.00", "Food & Drink", 12, 3)];
    const out = run({ monthRows, prevRows, today: 10 });
    const up = find(out, "category-up");
    expect(up?.title).toBe("More on Food & Drink");
    expect(up?.text).toContain("30% more on Food & Drink than at this point last month");
    expect(up?.category).toBe("Food & Drink");
  });

  it("compares whole months for a finished month and names it", () => {
    const prevRows = [row("100.00", "Transport", 11, 5), row("100.00", "Transport", 11, 25)];
    const monthRows = [row("150.00", "Transport", 12, 3)];
    const out = run({ monthRows, prevRows, today: null });
    const down = find(out, "category-down");
    expect(down?.tone).toBe("good");
    expect(down?.text).toBe("You spent 25% less on Transport than in Nov. Nice one!");
    expect(find(out, "total-down")?.text).toContain("in Dec");
  });

  it("ignores small category moves", () => {
    // RM10 -> RM15 is 50% but tiny; RM100 -> RM105 is only 5%. The total moves 9%.
    const prevRows = [row("10.00", "Fuel", 11, 1), row("100.00", "Groceries", 11, 1)];
    const monthRows = [row("15.00", "Fuel", 12, 1), row("105.00", "Groceries", 12, 1)];
    const out = run({ monthRows, prevRows });
    expect(kinds(out)).not.toContain("category-up");
    expect(kinds(out)).toContain("total-same");
  });

  it("reports total spending going up", () => {
    const out = run({ monthRows: [row("300.00", "Shopping", 12, 2)], prevRows: [row("200.00", "Shopping", 11, 2)] });
    expect(find(out, "total-up")?.text).toBe("You've spent RM 300.00 so far this month, 50% more than at this point last month.");
  });

  it("warns when a budget is already over", () => {
    const out = run({ monthRows: [row("345.00", "Food & Drink", 12, 2)], budgets: [budget("Food & Drink", "300.00")] });
    const over = out[0];
    expect(over.kind).toBe("budget-over");
    expect(over.tone).toBe("bad");
    expect(over.title).toBe("Over your Food & Drink budget");
    expect(over.text).toContain("RM 45.00 more than planned");
  });

  it("warns when a budget is nearly used, with a daily amount to stay on track", () => {
    const out = run({ monthRows: [row("850.00", "Shopping", 12, 2)], budgets: [budget("Overall", "1000.00")], today: 20 });
    const near = find(out, "budget-near");
    expect(near?.title).toBe("Almost at your monthly budget");
    // 31 days in December, 11 left, RM150 left: about RM13.63 a day.
    expect(near?.text).toBe("You've used 85% with 11 days to go. RM 150.00 is left, about RM 13.63 a day.");
  });

  it("warns early when the pace will go over a budget, but not in the first few days", () => {
    const monthRows = [row("200.00", "Groceries", 12, 2)];
    const budgets = [budget("Groceries", "400.00")];
    const pace = find(run({ monthRows, budgets, today: 10 }), "budget-pace");
    expect(pace?.text).toBe("At this pace you'll spend about RM 620.00 this month, around RM 220.00 more than your budget.");
    expect(find(run({ monthRows, budgets, today: 3 }), "budget-pace")).toBeUndefined();
  });

  it("cheers when every budget is on track", () => {
    const out = run({ monthRows: [row("50.00", "Groceries", 12, 2)], budgets: [budget("Groceries", "400.00"), budget("Overall", "2000.00")] });
    expect(find(out, "budgets-ok")?.title).toBe("All budgets on track");
  });

  it("only uses budgets in the same currency", () => {
    const out = run({ monthRows: [row("500.00", "Shopping", 12, 2)], budgets: [budget("Overall", "100.00", "SGD")] });
    expect(kinds(out)).not.toContain("budget-over");
    expect(kinds(out)).not.toContain("budgets-ok");
  });

  it("puts warnings before good news and facts", () => {
    const out = run({
      monthRows: [row("345.00", "Food & Drink", 12, 2), row("10.00", "Transport", 12, 2)],
      prevRows: [row("100.00", "Transport", 11, 2)],
      budgets: [budget("Food & Drink", "300.00")],
    });
    expect(out[0].kind).toBe("budget-over");
    expect(kinds(out).indexOf("category-down")).toBeGreaterThan(kinds(out).indexOf("total-up"));
    expect(kinds(out).at(-1)).toBe("top-category");
  });

  it("keeps the original order for ties", () => {
    const a: Insight = { id: "a", kind: "budget-over", tone: "bad", title: "A", text: "" };
    const b: Insight = { ...a, id: "b" };
    expect(sortInsights([a, b]).map((i) => i.id)).toEqual(["a", "b"]);
  });

  it("never uses jargon", () => {
    const out = run({
      monthRows: [row("345.00", "Food & Drink", 12, 2)],
      prevRows: [row("100.00", "Food & Drink", 11, 2)],
      budgets: [budget("Food & Drink", "300.00"), budget("Overall", "400.00")],
    });
    for (const i of out) expect(`${i.title} ${i.text}`).not.toMatch(/delta|variance|MoM|YoY|projection|threshold|NaN|undefined/i);
  });
});
