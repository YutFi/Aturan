/**
 * Malaysian resident individual income tax, Year of Assessment (YA) 2025 (income earned 1 Jan to 31 Dec 2025).
 *
 * Sources checked 2026-12-22: LHDN "Tax rate" page (hasil.gov.my) and the RinggitPlus YA2025 relief guide.
 * Budget 2027 (9 Oct 2026) proposed higher personal relief and new bands, but it is NOT law yet, so none of
 * it is used here. When the Finance Act passes, add a new dated data set below; do not edit this one.
 *
 * All amounts are whole ringgit. The calculator converts to sen.
 */

export type TaxBand = {
  /** Upper edge of the band in RM; null means "no upper limit". */
  upTo: number | null;
  /** Rate in percent (whole numbers only, so the sums stay exact). */
  ratePercent: number;
};

export type ReliefDef = {
  key: string;
  label: string;
  /** What the person can claim, in plain words. */
  hint: string;
  /** Yearly cap in RM, per person or, when `perChild` is set, per child. */
  cap: number;
};

export type TaxYearData = {
  year: number;
  label: string;
  checkedOn: string;
  /** "published": LHDN lists these rates for this year. "assumed": LHDN has not published them yet, so the last published table is reused. */
  ratesStatus: "published" | "assumed";
  /** Only the person themselves; always applied. */
  selfRelief: number;
  bands: readonly TaxBand[];
  /** Rebate for chargeable income at or below `rebateThreshold`. */
  rebate: number;
  rebateThreshold: number;
  spouseRelief: number;
  disabledSelfRelief: number;
  /** Relief per child under 18, and per child 18+ in higher education. */
  childRelief: number;
  childHigherEdRelief: number;
  /** Capped amounts the person types in. */
  reliefs: readonly ReliefDef[];
};

export const YA2025: TaxYearData = {
  year: 2025,
  label: "YA 2025",
  checkedOn: "2026-12-22",
  ratesStatus: "published",
  selfRelief: 9_000,
  bands: [
    { upTo: 5_000, ratePercent: 0 },
    { upTo: 20_000, ratePercent: 1 },
    { upTo: 35_000, ratePercent: 3 },
    { upTo: 50_000, ratePercent: 6 },
    { upTo: 70_000, ratePercent: 11 },
    { upTo: 100_000, ratePercent: 19 },
    { upTo: 400_000, ratePercent: 25 },
    { upTo: 600_000, ratePercent: 26 },
    { upTo: 2_000_000, ratePercent: 28 },
    { upTo: null, ratePercent: 30 },
  ],
  rebate: 400,
  rebateThreshold: 35_000,
  spouseRelief: 4_000,
  disabledSelfRelief: 7_000,
  childRelief: 2_000,
  childHigherEdRelief: 8_000,
  reliefs: [
    { key: "epf", label: "EPF contributions", hint: "Your own EPF share. Up to RM4,000.", cap: 4_000 },
    { key: "lifeInsurance", label: "Life insurance premiums", hint: "Up to RM3,000 (with EPF, RM7,000 together).", cap: 3_000 },
    { key: "medicalInsurance", label: "Education and medical insurance", hint: "Premiums paid. Up to RM4,000.", cap: 4_000 },
    { key: "medical", label: "Serious illness, fertility and your own check-ups", hint: "For you, spouse and children. Up to RM10,000.", cap: 10_000 },
    { key: "parentsMedical", label: "Parents' medical care", hint: "Up to RM8,000.", cap: 8_000 },
    { key: "lifestyle", label: "Lifestyle", hint: "Books, devices, internet, skills courses. Up to RM2,500.", cap: 2_500 },
    { key: "sports", label: "Sports and gym", hint: "Equipment, gym, competitions. Up to RM1,000.", cap: 1_000 },
    { key: "evCharging", label: "EV charging and food waste composter", hint: "Up to RM2,500.", cap: 2_500 },
    { key: "education", label: "Your own education fees", hint: "Up to RM7,000.", cap: 7_000 },
    { key: "prs", label: "PRS or deferred annuity", hint: "Up to RM3,000.", cap: 3_000 },
    { key: "sspn", label: "SSPN education savings", hint: "Net deposit. Up to RM8,000.", cap: 8_000 },
    { key: "socso", label: "SOCSO and EIS", hint: "Up to RM350.", cap: 350 },
    { key: "childcare", label: "Childcare or kindergarten fees", hint: "Child aged 6 or under. Up to RM3,000.", cap: 3_000 },
  ],
};

/** LHDN publishes one table for YA 2023, 2024 and 2025. YA 2026 reuses it until a new one is legislated. */
export const YA2026_ASSUMED: TaxYearData = { ...YA2025, year: 2026, label: "YA 2026", ratesStatus: "assumed" };

/** Every data set Aturan knows, newest first. */
export const TAX_YEARS: readonly TaxYearData[] = [YA2026_ASSUMED, YA2025];

/** The year people are usually estimating now: income earned this year, filed next year. */
export const DEFAULT_TAX_YEAR = 2026;

export function taxYearData(year: number): TaxYearData | null {
  return TAX_YEARS.find((d) => d.year === year) ?? null;
}
