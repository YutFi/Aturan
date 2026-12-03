import "server-only";

import { createClient } from "@supabase/supabase-js";
import { cleanSecretValue, normalizeSupabaseUrl } from "@/lib/env";

/**
 * Service-role client. BYPASSES Row Level Security, so only use it in server code
 * that has already authenticated the caller some other way (e.g. a webhook secret).
 * The key is read from a non-NEXT_PUBLIC variable and never reaches the browser.
 */
export function createAdminClient() {
  const url = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const key = cleanSecretValue(process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (!url || !key) {
    throw new Error("Supabase admin access is not configured on the server.");
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
