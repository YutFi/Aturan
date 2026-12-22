import { describe, expect, it } from "vitest";
import { computeLoan, effectiveRate, reducingPayment } from "@/lib/loan";

describe("loan calculator", () => {
  it("matches the standard reducing-balance payment", () => {
    // RM300,000 over 30 years at 4% a year is about RM1,432.25 a month.
    expect(computeLoan({ principal: 300_000, annualRatePercent: 4, months: 360, method: "reducing" })?.monthly).toBeCloseTo(1432.25, 2);
  });

  it("handles a 0% loan", () => {
    const r = computeLoan({ principal: 12_000, annualRatePercent: 0, months: 12, method: "reducing" });
    expect(r?.monthly).toBe(1000);
    expect(r?.totalInterest).toBe(0);
  });

  it("charges flat-rate interest on the full amount for the whole term", () => {
    // RM100,000 at 3% flat for 9 years: interest 27,000, monthly (100,000 + 27,000) / 108.
    const r = computeLoan({ principal: 100_000, annualRatePercent: 3, months: 108, method: "flat" });
    expect(r?.totalInterest).toBe(27_000);
    expect(r?.monthly).toBeCloseTo(1175.93, 2);
    // A 3% flat rate costs far more than 3% reducing: about 5.5% a year.
    expect(r?.effectiveRatePercent).toBeGreaterThan(5);
    expect(r?.effectiveRatePercent).toBeLessThan(6);
  });

  it("pays everything off: yearly principal adds up and the balance ends at zero", () => {
    for (const method of ["reducing", "flat"] as const) {
      const r = computeLoan({ principal: 50_000, annualRatePercent: 5, months: 66, method })!;
      expect(r.years.length).toBe(6);
      expect(r.years.reduce((s, y) => s + y.principalPaid, 0)).toBeCloseTo(50_000, 0);
      expect(r.years.at(-1)?.balance).toBeLessThan(1);
    }
  });

  it("returns null for input that cannot be a loan", () => {
    expect(computeLoan({ principal: 0, annualRatePercent: 4, months: 12, method: "reducing" })).toBeNull();
    expect(computeLoan({ principal: 1000, annualRatePercent: -1, months: 12, method: "reducing" })).toBeNull();
    expect(computeLoan({ principal: 1000, annualRatePercent: 4, months: 0, method: "flat" })).toBeNull();
  });

  it("finds the rate back from a payment", () => {
    expect(effectiveRate(100_000, reducingPayment(100_000, 6, 120), 120)).toBeCloseTo(6, 1);
  });
});
