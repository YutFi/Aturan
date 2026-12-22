import "server-only";

import { cleanRules, type CategoryRule } from "@/lib/categoriser";
import type { createAdminClient } from "@/lib/supabase/admin";

/**
 * One person's learned category rules, for the iPhone and Android endpoints.
 * Never throws: if the table is missing (database update not run yet) or unreadable, the built-in
 * categories are used and the payment is still saved.
 */
export async function loadRulesFor(admin: ReturnType<typeof createAdminClient>, userId: string): Promise<CategoryRule[]> {
  try {
    const { data, error } = await admin.from("category_rules").select("kind, key, category, hits").eq("user_id", userId).limit(3000);
    if (error || !data) return [];
    return cleanRules(data);
  } catch {
    return [];
  }
}
