import { describe, expect, it } from "vitest";
import { roadTaxSaloonPeninsular } from "@/lib/malaysia/road-tax";
import { NISAB_GOLD_GRAMS, zakat, zakatOf } from "@/lib/malaysia/zakat";

const base = { kind: "income" as const, amountCents: 0, grams: 0, goldPriceCents: 0, silverPriceCents: 0 };

describe("road tax, saloon car, Peninsular Malaysia", () => {
  it("matches the JPJ schedule at the sizes in the research report", () => {
    const rm = (cc: number) => (roadTaxSaloonPeninsular(cc) ?? 0) / 100;
    expect([1000, 1300, 1500, 1600].map(rm)).toEqual([20, 70, 90, 90]);
    expect([1800, 2000, 2500, 3000].map(rm)).toEqual([280, 380, 880, 2130]);
  });
  it("adds the per-cc charge just above each band", () => {
    expect(roadTaxSaloonPeninsular(1601)).toBe(20040);
    expect(roadTaxSaloonPeninsular(1700)).toBe(24000);
    expect(roadTaxSaloonPeninsular(2001)).toBe(38100);
    expect(roadTaxSaloonPeninsular(3001)).toBe(213450);
  });
  it("uses the 1,001 to 1,200cc band", () => {
    expect(roadTaxSaloonPeninsular(1001)).toBe(5500);
    expect(roadTaxSaloonPeninsular(1200)).toBe(5500);
  });
  it("refuses sizes that are not whole numbers in range", () => {
    for (const cc of [0, -5, 1.5, NaN, 10001]) expect(roadTaxSaloonPeninsular(cc)).toBeNull();
  });
});

describe("zakat", () => {
  it("is 2.5% rounded to the sen", () => {
    expect(zakatOf(6_000_000)).toBe(150_000);
    expect(zakatOf(4_000_033)).toBe(100_001);
    expect(zakatOf(-5)).toBe(0);
  });
  it("works income against a nisab of 85g of gold (report example: RM60,000 and a RM33,996 nisab)", () => {
    const price = 39_995; // RM399.95 a gram, so 85g is RM33,995.75
    const r = zakat({ ...base, amountCents: 6_000_000, goldPriceCents: price });
    expect(r.nisabCents).toBe(Math.round(NISAB_GOLD_GRAMS * price));
    expect(r.reachesNisab).toBe(true);
    expect(r.zakatCents).toBe(150_000);
  });
  it("owes nothing below the nisab", () => {
    const r = zakat({ ...base, kind: "savings", amountCents: 3_000_000, goldPriceCents: 45_000 });
    expect(r.reachesNisab).toBe(false);
    expect(r.zakatCents).toBe(0);
  });
  it("owes on savings at the nisab exactly", () => {
    const r = zakat({ ...base, kind: "savings", amountCents: 3_825_000, goldPriceCents: 45_000 });
    expect(r.reachesNisab).toBe(true);
    expect(r.zakatCents).toBe(95_625);
  });
  it("asks for a price instead of guessing", () => {
    const r = zakat({ ...base, amountCents: 6_000_000 });
    expect(r.needsPrice).toBe(true);
    expect(r.zakatCents).toBe(0);
    expect(zakat({ ...base, kind: "silver", grams: 700 }).needsPrice).toBe(true);
  });
  it("works gold by weight, with a nisab of 85g", () => {
    expect(zakat({ ...base, kind: "gold", grams: 84, goldPriceCents: 40_000 }).zakatCents).toBe(0);
    const r = zakat({ ...base, kind: "gold", grams: 100, goldPriceCents: 40_000 });
    expect(r.baseCents).toBe(4_000_000);
    expect(r.zakatCents).toBe(100_000);
  });
  it("works silver with a nisab of 595g", () => {
    expect(zakat({ ...base, kind: "silver", grams: 594, silverPriceCents: 500 }).zakatCents).toBe(0);
    expect(zakat({ ...base, kind: "silver", grams: 600, silverPriceCents: 500 }).zakatCents).toBe(7_500);
  });
  it("takes 2.5% of EPF savings with no nisab check", () => {
    const r = zakat({ ...base, kind: "epf", amountCents: 1_000_000 });
    expect(r.nisabCents).toBeNull();
    expect(r.reachesNisab).toBeNull();
    expect(r.zakatCents).toBe(25_000);
  });
  it("ignores junk numbers", () => {
    expect(zakat({ ...base, kind: "gold", grams: NaN, goldPriceCents: Infinity }).zakatCents).toBe(0);
    expect(zakat(base).empty).toBe(true);
  });
});
