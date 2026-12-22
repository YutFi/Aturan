import "server-only";

import type { createAdminClient } from "@/lib/supabase/admin";

type Db = ReturnType<typeof createAdminClient>;

export type SavedInMyr = { amount: string; currency: "MYR"; originalAmount: string | null; originalCurrency: string | null };

/**
 * After a payment in another currency is saved the database has already converted it. This reads
 * the ringgit value back so the Shortcut notification can say what was really entered.
 * Returns null if it cannot be read; callers then fall back to the amount that was parsed.
 */
export async function readSavedInMyr(db: Db, expenseId: string): Promise<SavedInMyr | null> {
  try {
    const { data, error } = await db.from("expenses").select("amount, original_amount, original_currency").eq("id", expenseId).maybeSingle();
    const r = data as { amount?: string | number; original_amount?: string | number | null; original_currency?: string | null } | null;
    if (error || !r || r.amount === undefined) return null;
    return {
      amount: Number(r.amount).toFixed(2),
      currency: "MYR",
      originalAmount: r.original_amount == null ? null : Number(r.original_amount).toFixed(2),
      originalCurrency: r.original_currency ?? null,
    };
  } catch {
    return null;
  }
}
