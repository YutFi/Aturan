import { describe, expect, it } from "vitest";
import { computeHealth, type HealthInput } from "@/lib/health";

const base: HealthInput = { receivedCents: 0, spentCents: 0, prevSoFarCents: 0, budgetCents: null, dayOfMonth: 15, daysInMonth: 30, activeDaysLast14: 10 };

describe("money health score", () => {
  it("says nothing until there is something to judge", () => {
    const r = computeHealth(base);
    expect(r.score).toBeNull();
    expect(r.band).toBe("none");
  });

  it("scores a saver highly", () => {
    const r = computeHealth({ ...base, receivedCents: 500_000, spentCents: 300_000, budgetCents: 400_000, prevSoFarCents: 320_000 });
    expect(r.score).toBeGreaterThanOrEqual(80);
    expect(r.band).toBe("great");
  });

  it("scores overspending low and points at the weakest factor", () => {
    const r = computeHealth({ ...base, receivedCents: 300_000, spentCents: 420_000, budgetCents: 300_000, prevSoFarCents: 200_000 });
    expect(r.score).toBeLessThan(40);
    expect(r.nextStep).toBeTruthy();
  });

  it("leaves out factors that have no data instead of marking them down", () => {
    const r = computeHealth({ ...base, budgetCents: 100_000, spentCents: 40_000 });
    expect(r.factors.map((f) => f.id).sort()).toEqual(["budget", "habit"]);
    expect(r.score).toBe(100);
  });

  it("stays between 0 and 100", () => {
    const r = computeHealth({ ...base, receivedCents: 1, spentCents: 9_999_999, budgetCents: 1, prevSoFarCents: 1, activeDaysLast14: 0 });
    expect(r.score).toBeGreaterThanOrEqual(0);
    expect(r.score).toBeLessThanOrEqual(100);
  });
});
