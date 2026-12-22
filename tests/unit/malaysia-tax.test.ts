import { describe, expect, it } from "vitest";
import { computeIncomeTax, emptyTaxInput, marginalRate, taxOnChargeable } from "@/lib/malaysia/tax";

describe("tax bands (YA 2025 resident rates)", () => {
  it.each([
    [0, 0], [5_000, 0], [20_000, 150], [35_000, 600], [50_000, 1_500], [70_000, 3_700],
    [100_000, 9_400], [400_000, 84_400], [600_000, 136_400], [2_000_000, 528_400], [2_500_000, 678_400],
  ])("tax on RM%i chargeable income is RM%i", (income, tax) => {
    expect(taxOnChargeable(income)).toBe(tax);
  });

  it("finds the rate on the next ringgit", () => {
    expect(marginalRate(4_000)).toBe(0);
    expect(marginalRate(60_000)).toBe(0.11);
    expect(marginalRate(5_000_000)).toBe(0.3);
  });
});

describe("computeIncomeTax", () => {
  it("gives everyone the RM9,000 individual relief", () => {
    const r = computeIncomeTax({ ...emptyTaxInput(), income: 60_000 });
    expect(r.chargeable).toBe(51_000);
    expect(r.taxPayable).toBe(taxOnChargeable(51_000));
  });

  it("applies the RM400 rebate only when chargeable income is RM35,000 or less", () => {
    const low = computeIncomeTax({ ...emptyTaxInput(), income: 44_000 }); // chargeable 35,000
    expect(low.taxBeforeRebate).toBe(600);
    expect(low.rebate).toBe(400);
    expect(low.taxPayable).toBe(200);
    const high = computeIncomeTax({ ...emptyTaxInput(), income: 44_001 });
    expect(high.rebate).toBe(0);
  });

  it("never lets the rebate or zakat push tax below zero", () => {
    const r = computeIncomeTax({ ...emptyTaxInput(), income: 20_000, zakat: 5_000 });
    expect(r.taxPayable).toBe(0);
    const z = computeIncomeTax({ ...emptyTaxInput(), income: 60_000, zakat: 100 });
    expect(z.zakatRebate).toBe(100);
    expect(z.taxPayable).toBe(z.taxBeforeRebate - 100);
  });

  it("caps each relief and the EPF plus life insurance pair", () => {
    const r = computeIncomeTax({ ...emptyTaxInput(), income: 100_000, reliefs: { epf: 9_999, life: 9_999, lifestyle: 5_000 } });
    const get = (label: RegExp) => r.reliefLines.find((l) => label.test(l.label))?.amount;
    expect(get(/EPF/)).toBe(4_000);
    expect(get(/Life/)).toBe(3_000);
    expect((get(/EPF/) ?? 0) + (get(/Life/) ?? 0)).toBeLessThanOrEqual(7_000);
    expect(get(/Lifestyle/)).toBe(2_500);
  });

  it("counts children and yes/no reliefs", () => {
    const r = computeIncomeTax({ ...emptyTaxInput(), income: 120_000, toggles: { spouse: true }, children: { childUnder18: 2, childStudyHigher: 1 } });
    // 9,000 + spouse 4,000 + 2 x 2,000 + 8,000
    expect(r.totalRelief).toBe(25_000);
    expect(r.chargeable).toBe(95_000);
  });

  it("limits donations to 10% of income", () => {
    const r = computeIncomeTax({ ...emptyTaxInput(), income: 50_000, donations: 20_000 });
    expect(r.donationsAllowed).toBe(5_000);
    expect(r.chargeable).toBe(36_000);
  });

  it("works out the balance against tax already paid, and ignores junk input", () => {
    const r = computeIncomeTax({ ...emptyTaxInput(), income: 60_000, paidAlready: 5_000 });
    expect(r.balance).toBe(r.taxPayable - 5_000);
    expect(r.balance).toBeLessThan(0);
    const junk = computeIncomeTax({ ...emptyTaxInput(), income: Number.NaN, reliefs: { epf: -50 }, children: { childUnder18: -3 } });
    expect(junk.taxPayable).toBe(0);
    expect(junk.chargeable).toBe(0);
  });
});
