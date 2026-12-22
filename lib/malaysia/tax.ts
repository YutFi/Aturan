/**
 * Malaysian resident income tax estimate. Pure functions, whole-sen arithmetic done in ringgit with
 * rounding at the end of each step. An estimate only: it never replaces LHDN's own calculation.
 */
import {
  AMOUNT_RELIEFS, CHILD_RELIEFS, DONATION_LIMIT_SHARE, FIXED_RELIEFS, INDIVIDUAL_RELIEF, REBATE_AMOUNT, REBATE_LIMIT,
  RESIDENT_BANDS, SHARED_CAPS, type Band,
} from "./tax-data";

const sen = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const num = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.max(0, n) : 0);

/** Tax on a chargeable income, before any rebate. */
export function taxOnChargeable(chargeable: number, bands: Band[] = RESIDENT_BANDS): number {
  const income = num(chargeable);
  let tax = 0;
  for (const b of bands) {
    if (income <= b.from) break;
    tax += (Math.min(income, b.to) - b.from) * b.rate;
  }
  return sen(tax);
}

/** Rate on the next ringgit of chargeable income. */
export function marginalRate(chargeable: number, bands: Band[] = RESIDENT_BANDS): number {
  const income = num(chargeable);
  return (bands.find((b) => income >= b.from && income < b.to) ?? bands[bands.length - 1]).rate;
}

export type TaxInput = {
  /** Total income for the year (salary, bonus, side income), before any relief. */
  income: number;
  /** Typed amounts for reliefs, by relief id. */
  reliefs: Record<string, number>;
  /** Yes/no reliefs by id. */
  toggles: Record<string, boolean>;
  /** Number of children, by child relief id. */
  children: Record<string, number>;
  /** Gifts to approved bodies. */
  donations: number;
  /** Zakat or fitrah paid. */
  zakat: number;
  /** Tax already paid through monthly deductions (PCB/MTD). */
  paidAlready: number;
};

export type ReliefLine = { label: string; amount: number };

export type TaxResult = {
  income: number;
  donationsAllowed: number;
  totalRelief: number;
  reliefLines: ReliefLine[];
  chargeable: number;
  taxBeforeRebate: number;
  rebate: number;
  zakatRebate: number;
  taxPayable: number;
  paidAlready: number;
  /** Positive: still to pay. Negative: refund due. */
  balance: number;
  effectiveRate: number;
  marginalRate: number;
  /** Tax per band for the breakdown bar. */
  bands: Array<{ from: number; to: number; rate: number; taxed: number; tax: number }>;
};

export function computeIncomeTax(input: TaxInput): TaxResult {
  const income = num(input.income);
  const lines: ReliefLine[] = [{ label: "Yourself and dependants", amount: INDIVIDUAL_RELIEF }];

  const claimed = new Map<string, number>();
  for (const r of AMOUNT_RELIEFS) claimed.set(r.id, clamp(num(input.reliefs[r.id]), 0, r.cap));
  for (const shared of SHARED_CAPS) {
    let total = shared.ids.reduce((s, id) => s + (claimed.get(id) ?? 0), 0);
    // Trim the later ones first so the cap is respected without surprising the first line.
    for (const id of [...shared.ids].reverse()) {
      if (total <= shared.cap) break;
      const cut = Math.min(claimed.get(id) ?? 0, total - shared.cap);
      claimed.set(id, (claimed.get(id) ?? 0) - cut);
      total -= cut;
    }
  }
  for (const r of AMOUNT_RELIEFS) {
    const amount = claimed.get(r.id) ?? 0;
    if (amount > 0) lines.push({ label: r.label, amount });
  }
  for (const f of FIXED_RELIEFS) if (input.toggles[f.id]) lines.push({ label: f.label, amount: f.amount });
  for (const c of CHILD_RELIEFS) {
    const count = Math.floor(clamp(num(input.children[c.id]), 0, 30));
    if (count > 0) lines.push({ label: `${c.label} (${count})`, amount: count * c.each });
  }

  const donationsAllowed = sen(Math.min(num(input.donations), income * DONATION_LIMIT_SHARE));
  const totalRelief = sen(lines.reduce((s, l) => s + l.amount, 0));
  const chargeable = Math.max(0, sen(income - donationsAllowed - totalRelief));

  const taxBeforeRebate = taxOnChargeable(chargeable);
  const rebate = chargeable > 0 && chargeable <= REBATE_LIMIT ? Math.min(REBATE_AMOUNT, taxBeforeRebate) : 0;
  const afterRebate = sen(taxBeforeRebate - rebate);
  const zakatRebate = Math.min(num(input.zakat), afterRebate);
  const taxPayable = sen(afterRebate - zakatRebate);
  const paidAlready = num(input.paidAlready);

  return {
    income,
    donationsAllowed,
    totalRelief,
    reliefLines: lines,
    chargeable,
    taxBeforeRebate,
    rebate,
    zakatRebate,
    taxPayable,
    paidAlready,
    balance: sen(taxPayable - paidAlready),
    effectiveRate: income > 0 ? taxPayable / income : 0,
    marginalRate: marginalRate(chargeable),
    bands: RESIDENT_BANDS.filter((b) => chargeable > b.from).map((b) => {
      const taxed = Math.min(chargeable, b.to) - b.from;
      return { from: b.from, to: b.to, rate: b.rate, taxed: sen(taxed), tax: sen(taxed * b.rate) };
    }),
  };
}

export const emptyTaxInput = (): TaxInput => ({ income: 0, reliefs: {}, toggles: {}, children: {}, donations: 0, zakat: 0, paidAlready: 0 });
