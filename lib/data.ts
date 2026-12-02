import "server-only";

import { DEFAULT_TIME_ZONE, safeTimeZone } from "@/lib/dates";
import type { BudgetRow, ExpenseRow } from "@/lib/stats";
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

export const EXPENSE_COLUMNS = "id, amount, currency, merchant, category, payment_method, source, transaction_date";

/** Loads expenses newest first, 1,000 rows at a time (the API's per-request cap). */
export async function loadExpenses(
  db: Db,
  range?: { from?: string; to?: string },
): Promise<{ rows: ExpenseRow[]; truncated: boolean; error: boolean }> {
  const rows: ExpenseRow[] = [];
  for (let offset = 0; offset < MAX_ROWS; offset += PAGE) {
    let q = db.from("expenses").select(EXPENSE_COLUMNS).order("transaction_date", { ascending: false }).order("id");
    if (range?.from) q = q.gte("transaction_date", range.from);
    if (range?.to) q = q.lt("transaction_date", range.to);
    const { data, error } = await q.range(offset, offset + PAGE - 1);
    if (error) return { rows, truncated: false, error: true };
    rows.push(...(data as ExpenseRow[]));
    if (data.length < PAGE) return { rows, truncated: false, error: false };
  }
  return { rows, truncated: true, error: false };
}

export async function loadBudgets(db: Db): Promise<{ rows: BudgetRow[]; error: boolean }> {
  const { data, error } = await db
    .from("budgets")
    .select("id, category, amount, currency, period")
    .order("category");
  if (error) return { rows: [], error: true };
  return { rows: data as BudgetRow[], error: false };
}
