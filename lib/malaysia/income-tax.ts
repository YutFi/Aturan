import type { TaxYearData } from "./tax-data";

/**
 * Estimates Malaysian resident individual income tax. Pure functions, money in whole sen.
 * This is an estimate for planning, not a tax return and not tax advice.
 */

export type TaxInput = {
  /** Yearly taxable income in sen (salary, bonus and other income that counts), before reliefs. */
  incomeCents: number;
  /** Other deductions in sen, such as approved donations. */
  otherDeductionsCents: number;
  /** What the person typed for each capped relief, in sen, keyed by `ReliefDef.key`. */
  reliefClaimsCents: Readonly<Record<string, number>>;
  hasSpouseRelief: boolean;
  disabledSelf: boolean;
  childrenUnder18: number;
  childrenHigherEd: number;
  /** Tax already paid through PCB / MTD or instalments, in sen. */
  taxPaidCents: number;
  /** Zakat and fitrah paid, in sen. Taken off the tax ringgit for ringgit, never below zero. */
  zakatCents?: number;
};

export type BandLine = { from: number; to: number | null; ratePercent: number; incomeCents: number; taxCents: number };
export type ReliefLine = { label: string; claimedCents: number; allowedCents: number };

export type TaxResult = {
  year: number;
  incomeCents: number;
  reliefLines: ReliefLine[];
  totalReliefCents: number;
  otherDeductionsCents: number;
  chargeableCents: number;
  bands: BandLine[];
  taxBeforeRebateCents: number;
  rebateCents: number;
  zakatRebateCents: number;
  taxPayableCents: number;
  taxPaidCents: number;
  /** Positive: still to pay. Negative: a refund is likely. */
  balanceCents: number;
  /** Tax payable as a share of income, in percent with one decimal. Null when there is no income. */
  effectiveRatePercent: number | null;
  /** Rate on the next ringgit earned. */
  marginalRatePercent: number;
};

const clamp = (n: number) => (Number.isFinite(n) && n > 0 ? Math.round(n) : 0);
const rm = (n: number) => n * 100;
const count = (n: number) => (Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), 30) : 0);

/** Tax on a chargeable income, band by band. */
export function taxOnChargeable(chargeableCents: number, data: TaxYearData): { bands: BandLine[]; totalCents: number; marginalRatePercent: number } {
  const chargeable = clamp(chargeableCents);
  const bands: BandLine[] = [];
  let lower = 0;
  let total = 0;
  let marginal = data.bands[0]?.ratePercent ?? 0;
  for (const band of data.bands) {
    const upper = band.upTo === null ? null : rm(band.upTo);
    if (chargeable > lower) {
      marginal = band.ratePercent;
      const inBand = (upper === null ? chargeable : Math.min(chargeable, upper)) - lower;
      const tax = Math.round((inBand * band.ratePercent) / 100);
      bands.push({ from: lower / 100, to: band.upTo, ratePercent: band.ratePercent, incomeCents: inBand, taxCents: tax });
      total += tax;
    }
    if (upper === null) break;
    lower = upper;
  }
  return { bands, totalCents: total, marginalRatePercent: marginal };
}

export function estimateTax(input: TaxInput, data: TaxYearData): TaxResult {
  const income = clamp(input.incomeCents);
  const reliefLines: ReliefLine[] = [{ label: "You (automatic)", claimedCents: rm(data.selfRelief), allowedCents: rm(data.selfRelief) }];
  if (input.disabledSelf) reliefLines.push({ label: "Disabled individual", claimedCents: rm(data.disabledSelfRelief), allowedCents: rm(data.disabledSelfRelief) });
  if (input.hasSpouseRelief) reliefLines.push({ label: "Spouse with no income", claimedCents: rm(data.spouseRelief), allowedCents: rm(data.spouseRelief) });
  const under18 = count(input.childrenUnder18);
  if (under18 > 0) reliefLines.push({ label: `${under18} child${under18 === 1 ? "" : "ren"} under 18`, claimedCents: rm(data.childRelief) * under18, allowedCents: rm(data.childRelief) * under18 });
  const higherEd = count(input.childrenHigherEd);
  if (higherEd > 0) reliefLines.push({ label: `${higherEd} child${higherEd === 1 ? "" : "ren"} in higher education`, claimedCents: rm(data.childHigherEdRelief) * higherEd, allowedCents: rm(data.childHigherEdRelief) * higherEd });
  for (const def of data.reliefs) {
    const claimed = clamp(input.reliefClaimsCents[def.key] ?? 0);
    if (claimed > 0) reliefLines.push({ label: def.label, claimedCents: claimed, allowedCents: Math.min(claimed, rm(def.cap)) });
  }

  const totalRelief = reliefLines.reduce((s, l) => s + l.allowedCents, 0);
  const otherDeductions = clamp(input.otherDeductionsCents);
  const chargeable = Math.max(0, income - otherDeductions - totalRelief);
  const { bands, totalCents: before, marginalRatePercent } = taxOnChargeable(chargeable, data);

  let rebate = 0;
  if (chargeable > 0 && chargeable <= rm(data.rebateThreshold)) {
    rebate = rm(data.rebate);
    if (input.hasSpouseRelief) rebate += rm(data.rebate);
  }
  const afterRebate = Math.max(0, before - rebate);
  const zakatRebate = Math.min(clamp(input.zakatCents ?? 0), afterRebate);
  const payable = afterRebate - zakatRebate;
  const paid = clamp(input.taxPaidCents);

  return {
    year: data.year,
    incomeCents: income,
    reliefLines,
    totalReliefCents: totalRelief,
    otherDeductionsCents: otherDeductions,
    chargeableCents: chargeable,
    bands,
    taxBeforeRebateCents: before,
    rebateCents: Math.min(rebate, before),
    zakatRebateCents: zakatRebate,
    taxPayableCents: payable,
    taxPaidCents: paid,
    balanceCents: payable - paid,
    effectiveRatePercent: income > 0 ? Math.round((payable / income) * 1000) / 10 : null,
    marginalRatePercent,
  };
}
