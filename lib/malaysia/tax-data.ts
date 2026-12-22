/**
 * Malaysian resident individual income tax: rates and relief caps, kept as dated data so a yearly
 * update is a data edit, not a code change. Source: LHDN (hasil.gov.my) YA 2025 relief summary and
 * rate table. Budget 2027 proposals (higher individual relief, new bands) are NOT included: they are
 * not law yet. Always shown to the person as an estimate.
 */

export type TaxYear = "2025" | "2026";

export const TAX_YEARS: Array<{ year: TaxYear; label: string; note: string }> = [
  { year: "2025", label: "YA 2025 (filing in 2026)", note: "LHDN rates and reliefs for income earned in 2025." },
  { year: "2026", label: "YA 2026 (filing in 2027)", note: "Uses the YA 2025 rules, because no change is law yet. Budget 2027 proposals are not included." },
];

/** Chargeable income bands: tax is `rate` on the part of income above `from` and up to `to`. */
export type Band = { from: number; to: number; rate: number };

export const RESIDENT_BANDS: Band[] = [
  { from: 0, to: 5_000, rate: 0 },
  { from: 5_000, to: 20_000, rate: 0.01 },
  { from: 20_000, to: 35_000, rate: 0.03 },
  { from: 35_000, to: 50_000, rate: 0.06 },
  { from: 50_000, to: 70_000, rate: 0.11 },
  { from: 70_000, to: 100_000, rate: 0.19 },
  { from: 100_000, to: 400_000, rate: 0.25 },
  { from: 400_000, to: 600_000, rate: 0.26 },
  { from: 600_000, to: 2_000_000, rate: 0.28 },
  { from: 2_000_000, to: Infinity, rate: 0.3 },
];

/** Everyone gets this one without claiming it. */
export const INDIVIDUAL_RELIEF = 9_000;
/** Personal rebate for chargeable income up to this amount. */
export const REBATE_LIMIT = 35_000;
export const REBATE_AMOUNT = 400;
/** Donations to approved bodies are deductible up to this share of aggregate income. */
export const DONATION_LIMIT_SHARE = 0.1;

export type ReliefGroup = "you" | "family" | "health" | "learning" | "saving" | "living";

/** A relief the person types an amount for. `cap` is the most LHDN lets them claim. */
export type AmountRelief = { id: string; group: ReliefGroup; label: string; cap: number; hint: string };

export const AMOUNT_RELIEFS: AmountRelief[] = [
  { id: "epf", group: "saving", label: "EPF (employee share)", cap: 4_000, hint: "Up to RM4,000. EPF and life insurance together are capped at RM7,000." },
  { id: "life", group: "saving", label: "Life insurance or takaful", cap: 3_000, hint: "Up to RM3,000, inside the RM7,000 shared cap with EPF." },
  { id: "prs", group: "saving", label: "Private Retirement Scheme or deferred annuity", cap: 3_000, hint: "Up to RM3,000." },
  { id: "sspn", group: "saving", label: "SSPN savings (deposits minus withdrawals)", cap: 8_000, hint: "Up to RM8,000 net for the year." },
  { id: "eduMedIns", group: "health", label: "Education or medical insurance", cap: 4_000, hint: "Up to RM4,000." },
  { id: "medical", group: "health", label: "Medical for you, spouse or children", cap: 10_000, hint: "Up to RM10,000, including serious illness, check-ups and vaccines (check-ups, vaccines and dental are RM1,000 each)." },
  { id: "parents", group: "health", label: "Medical care for parents or grandparents", cap: 8_000, hint: "Up to RM8,000. Needs a doctor's certificate." },
  { id: "equipment", group: "health", label: "Equipment for a disabled person", cap: 6_000, hint: "Up to RM6,000, for example a hearing aid or wheelchair." },
  { id: "socso", group: "saving", label: "SOCSO and EIS (employee share)", cap: 350, hint: "Up to RM350." },
  { id: "education", group: "learning", label: "Education fees for yourself", cap: 7_000, hint: "Up to RM7,000 for approved courses. Skills courses count up to RM2,000 of that." },
  { id: "lifestyle", group: "living", label: "Lifestyle (books, phone, internet, courses)", cap: 2_500, hint: "Up to RM2,500." },
  { id: "sports", group: "living", label: "Sports and gym", cap: 1_000, hint: "Up to RM1,000. Separate from lifestyle." },
  { id: "ev", group: "living", label: "EV charging or food waste composter", cap: 2_500, hint: "Up to RM2,500." },
  { id: "housing", group: "living", label: "First home loan interest", cap: 7_000, hint: "Up to RM7,000 (RM5,000 for homes RM500,001 to RM750,000), for 3 years. Contract signed 2025 to 2027." },
  { id: "childcare", group: "family", label: "Childcare or kindergarten fees (child 6 or under)", cap: 3_000, hint: "Up to RM3,000." },
  { id: "breastfeeding", group: "family", label: "Breastfeeding equipment", cap: 1_000, hint: "Up to RM1,000, once every 2 years." },
];

/** Combined caps: the listed reliefs together cannot go past `cap`. */
export const SHARED_CAPS: Array<{ ids: string[]; cap: number }> = [{ ids: ["epf", "life"], cap: 7_000 }];

/** Yes/no reliefs worth a fixed amount. */
export type FixedRelief = { id: string; label: string; amount: number; hint: string };
export const FIXED_RELIEFS: FixedRelief[] = [
  { id: "spouse", label: "Spouse with no income (or alimony)", amount: 4_000, hint: "RM4,000 if your spouse has no income, or for alimony to a former spouse." },
  { id: "disabled", label: "You are a disabled person", amount: 7_000, hint: "RM7,000 extra." },
  { id: "disabledSpouse", label: "Your spouse is a disabled person", amount: 6_000, hint: "RM6,000 extra." },
];

/** Reliefs counted per child. */
export type ChildRelief = { id: string; label: string; each: number; hint: string };
export const CHILD_RELIEFS: ChildRelief[] = [
  { id: "childUnder18", label: "Unmarried children under 18", each: 2_000, hint: "RM2,000 each." },
  { id: "childStudyHigher", label: "Children 18+ in diploma, degree or overseas study", each: 8_000, hint: "RM8,000 each, full-time." },
  { id: "childStudyOther", label: "Children 18+ in other full-time study", each: 2_000, hint: "RM2,000 each." },
  { id: "childDisabled", label: "Disabled unmarried children", each: 8_000, hint: "RM8,000 each." },
];

export const GROUP_LABELS: Record<ReliefGroup, string> = {
  you: "You",
  family: "Family",
  health: "Health",
  learning: "Learning",
  saving: "Savings and contributions",
  living: "Lifestyle and home",
};
