import { describe, expect, it } from "vitest";
import { centsToDecimalString, formatMoney, percentChange, toCents } from "@/lib/money";
import {
  addMonths, currentYearMonth, daysInMonth, monthKey, monthRangeIso, safeTimeZone, todayRangeIso, partsInZone,
} from "@/lib/dates";
import {
  budgetProgress, compareMonths, currenciesByUse, inMonth, lastMonths, spendByCategory, spendByDay,
  spendByMonth, spendByWeekday, splitByCurrency, topMerchants, totalCents, type ExpenseRow,
} from "@/lib/stats";

const TZ = "Asia/Kuala_Lumpur";
let n = 0;
function row(amount: string, category: string, iso: string, extra: Partial<ExpenseRow> = {}): ExpenseRow {
  return { id: `r${n++}`, amount, currency: "MYR", merchant: "Test", category, payment_method: "Card", source: "Test", transaction_date: iso, ...extra };
}

describe("money", () => {
  it("adds without floating-point drift", () => {
    expect(toCents("0.1") + toCents("0.2")).toBe(30);
    expect(totalCents([row("0.10", "Other", "2026-12-01T00:00:00Z"), row("0.20", "Other", "2026-12-01T00:00:00Z")])).toBe(30);
  });
  it("converts cents to a decimal string", () => {
    expect(centsToDecimalString(1250)).toBe("12.50");
    expect(centsToDecimalString(5)).toBe("0.05");
  });
  it("formats with the currency", () => {
    expect(formatMoney(2590, "MYR")).toContain("25.90");
    expect(formatMoney(2590, "MYR")).toMatch(/RM/);
    expect(formatMoney(1000, "XYZ")).toContain("10.00");
  });
  it("computes percent change only against a positive base", () => {
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(50, 100)).toBe(-50);
    expect(percentChange(10, 0)).toBeNull();
  });
  it("treats garbage as zero", () => {
    expect(toCents("abc")).toBe(0);
  });
});

describe("dates (user time zone)", () => {
  it("puts a late-night UTC time into the next day in Kuala Lumpur", () => {
    expect(partsInZone("2026-11-30T17:00:00Z", TZ)).toMatchObject({ year: 2026, month: 12, day: 1 });
  });
  it("computes month ranges in the zone", () => {
    expect(monthRangeIso({ year: 2026, month: 12 }, TZ)).toEqual({ from: "2026-11-30T16:00:00.000Z", to: "2026-12-31T16:00:00.000Z" });
  });
  it("computes today's range in the zone", () => {
    expect(todayRangeIso(Date.parse("2026-12-02T20:00:00Z"), TZ)).toEqual({ from: "2026-12-02T16:00:00.000Z", to: "2026-12-03T16:00:00.000Z" });
  });
  it("rolls months across year ends", () => {
    expect(addMonths({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(addMonths({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(monthKey({ year: 2026, month: 3 })).toBe("2026-03");
  });
  it("knows month lengths", () => {
    expect(daysInMonth({ year: 2028, month: 2 })).toBe(29);
    expect(daysInMonth({ year: 2026, month: 2 })).toBe(28);
  });
  it("falls back for an invalid time zone", () => {
    expect(safeTimeZone("Not/AZone")).toBe(TZ);
    expect(safeTimeZone(null)).toBe(TZ);
    expect(safeTimeZone("Asia/Singapore")).toBe("Asia/Singapore");
  });
  it("finds the current month in the zone", () => {
    expect(currentYearMonth(Date.parse("2026-12-31T17:00:00Z"), TZ)).toEqual({ year: 2027, month: 1 });
  });
});

describe("stats", () => {
  const dec = { year: 2026, month: 12 };
  const rows = [
    row("10.00", "Food & Drink", "2026-12-01T04:00:00Z", { merchant: "A" }),
    row("20.00", "Food & Drink", "2026-12-02T04:00:00Z", { merchant: "A", payment_method: null }),
    row("5.00", "Transport", "2026-12-02T05:00:00Z", { merchant: "B" }),
    row("99.00", "Shopping", "2026-11-15T04:00:00Z", { merchant: "C" }),
    row("7.00", "Weird", "2026-12-03T04:00:00Z", { merchant: "D", currency: "SGD" }),
  ];

  it("splits by currency and never mixes them", () => {
    const split = splitByCurrency(rows);
    expect(totalCents(split.get("MYR")!)).toBe(13400);
    expect(totalCents(split.get("SGD")!)).toBe(700);
    expect(currenciesByUse(rows, "SGD")).toEqual(["SGD", "MYR"]);
  });
  it("filters a month in the user's zone", () => {
    expect(inMonth(rows, dec, TZ)).toHaveLength(4);
  });
  it("groups by category with shares, unknown categories go to Other", () => {
    const slices = spendByCategory(rows.filter((r) => r.currency === "MYR" && r.category !== "Shopping"));
    expect(slices[0]).toMatchObject({ label: "Food & Drink", cents: 3000 });
    expect(slices[0].share).toBeCloseTo(3000 / 3500);
    expect(spendByCategory([rows[4]])[0].label).toBe("Other");
  });
  it("lists top merchants", () => {
    expect(topMerchants(rows, 2).map((s) => s.label)).toEqual(["C", "A"]);
  });
  it("fills every day of the month", () => {
    const days = spendByDay(inMonth(rows, dec, TZ).filter((r) => r.currency === "MYR"), dec, TZ);
    expect(days).toHaveLength(31);
    expect(days[0].cents).toBe(1000);
    expect(days[1].cents).toBe(2500);
    expect(days[10].cents).toBe(0);
  });
  it("builds a monthly trend", () => {
    const months = lastMonths(dec, 3);
    expect(months.map(monthKey)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(spendByMonth(rows.filter((r) => r.currency === "MYR"), months, TZ).map((m) => m.cents)).toEqual([0, 9900, 3500]);
  });
  it("totals per weekday", () => {
    const w = spendByWeekday([rows[0]], TZ); // 2026-12-01 is a Tuesday
    expect(w[2]).toBe(1000);
    expect(w.reduce((a, b) => a + b, 0)).toBe(1000);
  });
  it("compares months", () => {
    const cmp = compareMonths([rows[0], rows[1]], [rows[3]]);
    expect(cmp.currentCents).toBe(3000);
    expect(cmp.previousCents).toBe(9900);
    expect(cmp.changePercent).toBe(-70);
    expect(cmp.categories[0].category).toBe("Shopping");
  });
  it("tracks budgets by category, overall and currency", () => {
    const month = inMonth(rows, dec, TZ);
    const food = budgetProgress({ id: "b", category: "Food & Drink", amount: "25.00", currency: "MYR", period: "monthly" }, month);
    expect(food).toMatchObject({ spentCents: 3000, remainingCents: -500, percent: 120, exceeded: true });
    const overall = budgetProgress({ id: "b", category: "Overall", amount: "100.00", currency: "MYR", period: "monthly" }, month);
    expect(overall).toMatchObject({ spentCents: 3500, remainingCents: 6500, exceeded: false });
    const sgd = budgetProgress({ id: "b", category: "Overall", amount: "10.00", currency: "SGD", period: "monthly" }, month);
    expect(sgd.spentCents).toBe(700);
  });
});
