import "server-only";

import { cleanRules, type CategoryRule } from "@/lib/categoriser";
import { DEFAULT_TIME_ZONE, safeTimeZone } from "@/lib/dates";
import { TAX_PROFILE_COLUMNS, type TaxProfileRow } from "@/lib/malaysia/tax-profile";
import type { BillRow } from "@/lib/recurring";
import { spendingOnly, type BudgetRow, type ExpenseRow } from "@/lib/stats";
import type { createClient } from "@/lib/supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;

export type Profile = { default_currency: string; timezone: string };

export const FALLBACK_PROFILE: Profile = { default_currency: "MYR", timezone: DEFAULT_TIME_ZONE };

/** Never throws: an unreadable profile falls back to Malaysian defaults. */
export async function loadProfile(db: Db, userId: string): Promise<{ profile: Profile; ok: boolean }> {
  const { data, error } = await db.from("profiles").select("default_currency, timezone").eq("id", userId).maybeSingle();
  if (error || !data) return { profile: FALLBACK_PROFILE, ok: false };
  return { profile: { default_currency: data.default_currency, timezone: safeTimeZone(data.timezone) }, ok: true };
}

const PAGE = 1000;
/** A personal tracker will not get near this; it only stops a runaway query. */
const MAX_ROWS = 20000;

export const EXPENSE_COLUMNS = "id, amount, currency, merchant, category, payment_method, source, transaction_date, entry_type, from_account, to_account, original_amount, original_currency, fx_rate, fx_rate_date, fx_source";

export type LoadedExpenses = {
  /** Spending only. Every total, chart and budget uses this, so money received never inflates them. */
  rows: ExpenseRow[];
  /** Everything: spending, money received and wallet top-ups, for the list and the money-in summary. */
  entries: ExpenseRow[];
  truncated: boolean;
  error: boolean;
};

/** Loads entries newest first, 1,000 rows at a time (the API's per-request cap). */
export async function loadExpenses(db: Db, range?: { from?: string; to?: string }): Promise<LoadedExpenses> {
  const all = await loadEntries(db, range);
  return { ...all, rows: spendingOnly(all.entries) };
}

async function loadEntries(db: Db, range?: { from?: string; to?: string }): Promise<{ entries: ExpenseRow[]; truncated: boolean; error: boolean }> {
  const rows: ExpenseRow[] = [];
  for (let offset = 0; offset < MAX_ROWS; offset += PAGE) {
    let q = db.from("expenses").select(EXPENSE_COLUMNS).order("transaction_date", { ascending: false }).order("id");
    if (range?.from) q = q.gte("transaction_date", range.from);
    if (range?.to) q = q.lt("transaction_date", range.to);
    const { data, error } = await q.range(offset, offset + PAGE - 1);
    if (error) return { entries: rows, truncated: false, error: true };
    rows.push(...(data as ExpenseRow[]));
    if (data.length < PAGE) return { entries: rows, truncated: false, error: false };
  }
  return { entries: rows, truncated: true, error: false };
}

/** The newest saved exchange rate, so Settings can say how fresh the rates are. Never throws. */
export async function loadFxStatus(db: Db): Promise<{ rate_date: string; source: string } | null> {
  const { data, error } = await db.from("fx_rates").select("rate_date, source").order("rate_date", { ascending: false }).order("source").limit(1).maybeSingle();
  return error || !data ? null : (data as { rate_date: string; source: string });
}

export async function loadBudgets(db: Db): Promise<{ rows: BudgetRow[]; error: boolean }> {
  const { data, error } = await db
    .from("budgets")
    .select("id, category, amount, currency, period")
    .order("category");
  if (error) return { rows: [], error: true };
  return { rows: data as BudgetRow[], error: false };
}

/**
 * Recurring bills, including ones marked "not a bill". `missing` is true when the table does not
 * exist yet (the database update has not been run), so pages can explain that instead of failing.
 */
export async function loadBills(db: Db): Promise<{ rows: BillRow[]; error: boolean; missing: boolean }> {
  const { data, error } = await db
    .from("recurring_bills")
    .select("id, name, match_key, amount, currency, category, frequency, next_due, remind_days, status")
    .order("next_due");
  if (error) {
    const missing = error.code === "42P01" || error.code === "PGRST205" || /recurring_bills/.test(error.message ?? "");
    return { rows: [], error: !missing, missing };
  }
  return { rows: data as BillRow[], error: false, missing: false };
}

/** Learned category rules. An unreadable or missing table just means "nothing learned yet". */
export async function loadCategoryRules(db: Db): Promise<CategoryRule[]> {
  const { data, error } = await db.from("category_rules").select("kind, key, category, hits").order("kind").order("key").limit(3000);
  if (error || !data) return [];
  return cleanRules(data);
}

/**
 * Saved income tax figures, newest year first. `missing` is true when the table does not exist yet (the
 * database update has not been run), so the tax page still works as a calculator that cannot save.
 */
export async function loadTaxProfiles(db: Db): Promise<{ rows: TaxProfileRow[]; error: boolean; missing: boolean }> {
  const { data, error } = await db.from("tax_profiles").select(TAX_PROFILE_COLUMNS).order("ya", { ascending: false });
  if (error) {
    const missing = error.code === "42P01" || error.code === "PGRST205" || /tax_profiles/.test(error.message ?? "");
    return { rows: [], error: !missing, missing };
  }
  return { rows: data as TaxProfileRow[], error: false, missing: false };
}
