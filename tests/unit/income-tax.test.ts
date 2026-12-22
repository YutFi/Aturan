import { describe, expect, it } from "vitest";
import { estimateTax, taxOnChargeable, type TaxInput } from "@/lib/malaysia/income-tax";
import { DEFAULT_TAX_YEAR, TAX_YEARS, YA2025, taxYearData } from "@/lib/malaysia/tax-data";

// Synthetic figures only. Expected totals are the cumulative amounts on the LHDN YA2023-2025 resident rate table.
const rm = (n: number) => Math.round(n * 100);
function input(partial: Partial<TaxInput> = {}): TaxInput {
  return {
    incomeCents: 0, otherDeductionsCents: 0, reliefClaimsCents: {}, hasSpouseRelief: false, disabledSelf: false,
    childrenUnder18: 0, childrenHigherEd: 0, taxPaidCents: 0, ...partial,
  };
}

describe("YA2025 data", () => {
  it("is dated, lists bands in order and ends with an open band", () => {
    expect(TAX_YEARS).toContain(YA2025);
    expect(YA2025.year).toBe(2025);
    const edges = YA2025.bands.map((b) => b.upTo);
    expect(edges.at(-1)).toBeNull();
    const closed = edges.slice(0, -1) as number[];
    expect([...closed].sort((a, b) => a - b)).toEqual(closed);
    const rates = YA2025.bands.map((b) => b.ratePercent);
    expect(rates).toEqual([0, 1, 3, 6, 11, 19, 25, 26, 28, 30]);
  });
  it("reuses the published table for YA 2026 and says so", () => {
    expect(DEFAULT_TAX_YEAR).toBe(2026);
    const ya26 = taxYearData(2026);
    expect(ya26?.ratesStatus).toBe("assumed");
    expect(ya26?.bands).toEqual(YA2025.bands);
    expect(taxYearData(2025)?.ratesStatus).toBe("published");
    expect(taxYearData(2030)).toBeNull();
  });
  it("has unique relief keys", () => {
    const keys = YA2025.reliefs.map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("bracket maths", () => {
  it("matches the LHDN cumulative tax at every band edge", () => {
    const cumulative: Array<[number, number]> = [
      [5_000, 0], [20_000, 150], [35_000, 600], [50_000, 1_500], [70_000, 3_700],
      [100_000, 9_400], [400_000, 84_400], [600_000, 136_400], [2_000_000, 528_400],
    ];
    for (const [chargeable, tax] of cumulative) {
      expect(taxOnChargeable(rm(chargeable), YA2025).totalCents, `RM${chargeable}`).toBe(rm(tax));
    }
  });
  it("taxes only the part above a band edge at the next rate", () => {
    expect(taxOnChargeable(rm(35_001), YA2025).totalCents).toBe(rm(600.06));
    expect(taxOnChargeable(rm(2_100_000), YA2025).totalCents).toBe(rm(558_400));
  });
  it("handles zero, negative and nonsense without throwing", () => {
    expect(taxOnChargeable(0, YA2025)).toMatchObject({ totalCents: 0, bands: [] });
    expect(taxOnChargeable(-5, YA2025).totalCents).toBe(0);
    expect(taxOnChargeable(Number.NaN, YA2025).totalCents).toBe(0);
  });
  it("reports the rate on the next ringgit", () => {
    expect(taxOnChargeable(rm(51_000), YA2025).marginalRatePercent).toBe(11);
    expect(taxOnChargeable(rm(3_000_000), YA2025).marginalRatePercent).toBe(30);
  });
  it("splits income across bands", () => {
    const { bands } = taxOnChargeable(rm(51_000), YA2025);
    expect(bands.map((b) => b.taxCents)).toEqual([0, rm(150), rm(450), rm(900), rm(110)]);
    expect(bands.reduce((s, b) => s + b.incomeCents, 0)).toBe(rm(51_000));
  });
});

describe("estimateTax", () => {
  it("applies the RM9,000 personal relief and the bands", () => {
    const r = estimateTax(input({ incomeCents: rm(60_000) }), YA2025);
    expect(r.chargeableCents).toBe(rm(51_000));
    expect(r.taxPayableCents).toBe(rm(1_610));
    expect(r.rebateCents).toBe(0);
    expect(r.effectiveRatePercent).toBe(2.7);
  });
  it("gives the RM400 rebate when chargeable income is RM35,000 or less", () => {
    const r = estimateTax(input({ incomeCents: rm(36_000) }), YA2025);
    expect(r.chargeableCents).toBe(rm(27_000));
    expect(r.taxBeforeRebateCents).toBe(rm(360));
    expect(r.rebateCents).toBe(rm(360));
    expect(r.taxPayableCents).toBe(0);
    const edge = estimateTax(input({ incomeCents: rm(44_000) }), YA2025);
    expect(edge.chargeableCents).toBe(rm(35_000));
    expect(edge.taxPayableCents).toBe(rm(200));
    const over = estimateTax(input({ incomeCents: rm(44_001) }), YA2025);
    expect(over.rebateCents).toBe(0);
    expect(over.taxPayableCents).toBe(rm(600.06));
  });
  it("adds a second RM400 rebate with spouse relief, never more than the tax", () => {
    const r = estimateTax(input({ incomeCents: rm(52_000), hasSpouseRelief: true }), YA2025);
    expect(r.chargeableCents).toBe(rm(39_000));
    expect(r.rebateCents).toBe(0);
    const low = estimateTax(input({ incomeCents: rm(41_000), hasSpouseRelief: true }), YA2025);
    expect(low.chargeableCents).toBe(rm(28_000));
    expect(low.taxBeforeRebateCents).toBe(rm(390));
    expect(low.rebateCents).toBe(rm(390));
    expect(low.taxPayableCents).toBe(0);
  });
  it("takes zakat off the tax ringgit for ringgit, never below zero", () => {
    const some = estimateTax(input({ incomeCents: rm(60_000), zakatCents: rm(500) }), YA2025);
    expect(some.zakatRebateCents).toBe(rm(500));
    expect(some.taxPayableCents).toBe(rm(1_110));
    const lots = estimateTax(input({ incomeCents: rm(60_000), zakatCents: rm(5_000), taxPaidCents: rm(1_000) }), YA2025);
    expect(lots.zakatRebateCents).toBe(rm(1_610));
    expect(lots.taxPayableCents).toBe(0);
    expect(lots.balanceCents).toBe(-rm(1_000));
  });
  it("applies the personal rebate before zakat", () => {
    const r = estimateTax(input({ incomeCents: rm(43_000), zakatCents: rm(100) }), YA2025);
    expect(r.taxBeforeRebateCents).toBe(rm(570));
    expect(r.rebateCents).toBe(rm(400));
    expect(r.zakatRebateCents).toBe(rm(100));
    expect(r.taxPayableCents).toBe(rm(70));
  });
  it("caps each relief and ignores negatives", () => {
    const r = estimateTax(input({ incomeCents: rm(120_000), reliefClaimsCents: { lifestyle: rm(5_000), epf: rm(3_000), sports: -50 } }), YA2025);
    const line = (label: string) => r.reliefLines.find((l) => l.label.startsWith(label));
    expect(line("Lifestyle")).toMatchObject({ claimedCents: rm(5_000), allowedCents: rm(2_500) });
    expect(line("EPF")?.allowedCents).toBe(rm(3_000));
    expect(line("Sports")).toBeUndefined();
    expect(r.totalReliefCents).toBe(rm(9_000 + 2_500 + 3_000));
  });
  it("counts spouse, disabled and children reliefs", () => {
    const r = estimateTax(input({ incomeCents: rm(200_000), hasSpouseRelief: true, disabledSelf: true, childrenUnder18: 2, childrenHigherEd: 1 }), YA2025);
    expect(r.totalReliefCents).toBe(rm(9_000 + 7_000 + 4_000 + 4_000 + 8_000));
  });
  it("subtracts other deductions and never goes below zero", () => {
    expect(estimateTax(input({ incomeCents: rm(70_000), otherDeductionsCents: rm(1_000) }), YA2025).chargeableCents).toBe(rm(60_000));
    const none = estimateTax(input({ incomeCents: rm(5_000) }), YA2025);
    expect(none.chargeableCents).toBe(0);
    expect(none.taxPayableCents).toBe(0);
  });
  it("compares with tax already paid, with a negative balance meaning a refund", () => {
    const owe = estimateTax(input({ incomeCents: rm(60_000), taxPaidCents: rm(1_000) }), YA2025);
    expect(owe.balanceCents).toBe(rm(610));
    const refund = estimateTax(input({ incomeCents: rm(60_000), taxPaidCents: rm(2_000) }), YA2025);
    expect(refund.balanceCents).toBe(-rm(390));
  });
  it("returns no effective rate without income", () => {
    expect(estimateTax(input(), YA2025).effectiveRatePercent).toBeNull();
  });
  it("matches a high earner worked by hand", () => {
    const r = estimateTax(input({ incomeCents: rm(500_000) }), YA2025);
    expect(r.chargeableCents).toBe(rm(491_000));
    expect(r.taxPayableCents).toBe(rm(84_400 + 91_000 * 0.26));
    expect(r.marginalRatePercent).toBe(26);
  });
});
