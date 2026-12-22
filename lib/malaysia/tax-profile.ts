import { centsToDecimalString, toCents } from "@/lib/money";
import type { TaxInput } from "./income-tax";
import { isIsoDay, type FilingType } from "./tax-deadlines";

/** What Aturan stores about a person's tax figures, one row per Year of Assessment. Amounts are RM. */
export type TaxProfileRow = {
  ya: number;
  income: number | string;
  tax_paid: number | string;
  other_deductions: number | string;
  zakat: number | string;
  spouse: boolean;
  disabled: boolean;
  kids: number;
  kids_ed: number;
  claims: Record<string, number> | null;
  filing_type: FilingType;
  deadline: string | null;
  reminders_on: boolean;
  filed: boolean;
};

export const TAX_PROFILE_COLUMNS = "ya, income, tax_paid, other_deductions, zakat, spouse, disabled, kids, kids_ed, claims, filing_type, deadline, reminders_on, filed";

const cents = (v: number | string | null | undefined) => (v === null || v === undefined ? 0 : toCents(v));

export function inputFromRow(row: TaxProfileRow): TaxInput {
  const claims: Record<string, number> = {};
  for (const [k, v] of Object.entries(row.claims ?? {})) claims[k] = typeof v === "number" ? toCents(v) : 0;
  return {
    incomeCents: cents(row.income),
    otherDeductionsCents: cents(row.other_deductions),
    reliefClaimsCents: claims,
    hasSpouseRelief: row.spouse,
    disabledSelf: row.disabled,
    childrenUnder18: row.kids,
    childrenHigherEd: row.kids_ed,
    taxPaidCents: cents(row.tax_paid),
    zakatCents: cents(row.zakat),
  };
}

/** The values to write: whole-sen decimals, claims in RM, a bad deadline dropped. */
export function rowFromInput(input: TaxInput, extra: { ya: number; filingType: FilingType; deadline: string | null; remindersOn: boolean; filed: boolean }) {
  const claims: Record<string, number> = {};
  for (const [k, v] of Object.entries(input.reliefClaimsCents)) if (v > 0) claims[k] = Number(centsToDecimalString(v));
  return {
    ya: extra.ya,
    income: centsToDecimalString(Math.max(0, input.incomeCents)),
    tax_paid: centsToDecimalString(Math.max(0, input.taxPaidCents)),
    other_deductions: centsToDecimalString(Math.max(0, input.otherDeductionsCents)),
    zakat: centsToDecimalString(Math.max(0, input.zakatCents ?? 0)),
    spouse: input.hasSpouseRelief,
    disabled: input.disabledSelf,
    kids: Math.min(30, Math.max(0, input.childrenUnder18)),
    kids_ed: Math.min(30, Math.max(0, input.childrenHigherEd)),
    claims,
    filing_type: extra.filingType,
    deadline: extra.deadline && isIsoDay(extra.deadline) ? extra.deadline : null,
    reminders_on: extra.remindersOn,
    filed: extra.filed,
  };
}
