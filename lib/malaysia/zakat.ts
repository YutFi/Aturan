/**
 * Zakat on money, gold, silver and EPF savings, worked out the same way the state zakat centres explain it.
 *
 * The rate is 2.5%. The nisab (the least you must have before zakat applies) is 85 g of gold, or 595 g of silver
 * for silver. Gold and silver prices move every day, so the nisab is worked out from the price the person types,
 * never stored. Each state centre sets its own final nisab, so the page tells people to check with theirs.
 * Sources: Zakat Selangor, PPZ-MAIWP and Mufti Wilayah Persekutuan (Aturan research report, 2026-12-20).
 */

export const ZAKAT_RATE_PERMILLE = 25; // 2.5%
export const NISAB_GOLD_GRAMS = 85;
export const NISAB_SILVER_GRAMS = 595;

export type ZakatKind = "income" | "savings" | "gold" | "silver" | "epf";

export const ZAKAT_KINDS: ReadonlyArray<{ kind: ZakatKind; label: string; hint: string }> = [
  { kind: "income", label: "Income", hint: "What you earn in a year" },
  { kind: "savings", label: "Savings", hint: "Money you kept for a full year" },
  { kind: "gold", label: "Gold", hint: "Gold you keep" },
  { kind: "silver", label: "Silver", hint: "Silver you keep" },
  { kind: "epf", label: "EPF", hint: "EPF savings you took out" },
];

export type ZakatInput = {
  kind: ZakatKind;
  /** Yearly income, savings balance or EPF amount, in sen. Not used for gold and silver. */
  amountCents: number;
  /** Grams of gold or silver. */
  grams: number;
  /** Today's price of one gram of gold, in sen. Needed for income, savings and gold. */
  goldPriceCents: number;
  /** Today's price of one gram of silver, in sen. Needed for silver. */
  silverPriceCents: number;
};

export type ZakatResult = {
  /** What the 2.5% is taken from, in sen. */
  baseCents: number;
  /** The least you must have, in sen. Null when there is none to check (EPF) or the price is missing. */
  nisabCents: number | null;
  /** True when a price is needed but missing, so no answer can be given yet. */
  needsPrice: boolean;
  /** Null when there is no nisab to compare with. */
  reachesNisab: boolean | null;
  zakatCents: number;
  /** True when there is nothing entered yet. */
  empty: boolean;
};

const whole = (n: number) => (Number.isFinite(n) && n > 0 ? Math.round(n) : 0);

/** 2.5% of an amount, rounded to the nearest sen. */
export function zakatOf(cents: number): number {
  return Math.round((whole(cents) * ZAKAT_RATE_PERMILLE) / 1000);
}

export function zakat(input: ZakatInput): ZakatResult {
  const grams = Number.isFinite(input.grams) && input.grams > 0 ? input.grams : 0;
  const gold = whole(input.goldPriceCents);
  const silver = whole(input.silverPriceCents);

  let baseCents: number;
  let nisabCents: number | null = null;
  let needsPrice = false;

  switch (input.kind) {
    case "gold":
      baseCents = Math.round(grams * gold);
      nisabCents = gold > 0 ? Math.round(NISAB_GOLD_GRAMS * gold) : null;
      needsPrice = gold === 0;
      break;
    case "silver":
      baseCents = Math.round(grams * silver);
      nisabCents = silver > 0 ? Math.round(NISAB_SILVER_GRAMS * silver) : null;
      needsPrice = silver === 0;
      break;
    case "epf":
      // The Federal Territories Mufti's ruling gives the 2.5% and the one-year wait, but no separate EPF nisab.
      baseCents = whole(input.amountCents);
      break;
    default:
      baseCents = whole(input.amountCents);
      nisabCents = gold > 0 ? Math.round(NISAB_GOLD_GRAMS * gold) : null;
      needsPrice = gold === 0;
  }

  const empty = baseCents === 0;
  const reachesNisab = nisabCents === null ? null : baseCents >= nisabCents;
  const owes = !needsPrice && !empty && reachesNisab !== false;
  return { baseCents, nisabCents, needsPrice, reachesNisab, zakatCents: owes ? zakatOf(baseCents) : 0, empty };
}
