import "server-only";

import { currentYearMonth, monthKey } from "@/lib/dates";
import { parsePeriod } from "@/lib/backup/report";
import type { createAdminClient } from "@/lib/supabase/admin";

/** A month that exists and is not in the future (in the user's time zone). */
export function validPeriod(value: unknown, now: Date, timeZone: string): string | null {
  if (typeof value !== "string" || !parsePeriod(value)) return null;
  return value <= monthKey(currentYearMonth(now, timeZone)) ? value : null;
}

/** Per-user rate limit on actions that talk to Google. Fails closed: if the limiter is down, don't run. */
export async function allowAction(admin: ReturnType<typeof createAdminClient>, userId: string, name: string, limit: number, windowSeconds: number): Promise<boolean> {
  const { data, error } = await admin.rpc("rate_limit_hit", { p_key: `${name}:${userId}`, p_limit: limit, p_window_seconds: windowSeconds });
  return !error && data === true;
}
