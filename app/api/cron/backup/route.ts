import { timingSafeEqual } from "node:crypto";
import { NextResponse, connection } from "next/server";
import { processUser } from "@/lib/backup/engine";
import { createDeps } from "@/lib/backup/supabase-store";
import { createAdminClient } from "@/lib/supabase/admin";

// A daily job is the most Vercel's free plan allows. Months are also checked whenever someone opens
// Aturan, so a missed run only delays a backup; it never loses one.
export const maxDuration = 60;

const BUDGET_MS = 45_000;

function authorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Scheduled by Vercel Cron (see vercel.json). Backs up finished months, then cleans up old records. */
export async function GET(request: Request) {
  await connection();
  if (!authorised(request)) return NextResponse.json({ status: "unauthorized" }, { status: 401 });

  const started = Date.now();
  const admin = createAdminClient();
  const deps = createDeps(admin);
  const { data, error } = await admin.rpc("list_connected_drive_users");
  if (error) {
    console.error("[cron] could not list users");
    return NextResponse.json({ status: "error" }, { status: 500 });
  }

  let users = 0, backedUp = 0, failed = 0, deleted = 0, skipped = 0;
  for (const row of (data ?? []) as Array<{ user_id: string }>) {
    if (Date.now() - started > BUDGET_MS) { skipped++; continue; } // picked up by the next run or on open
    try {
      const r = await processUser(deps, row.user_id, { maxMonths: 3 });
      users++;
      backedUp += r.backedUp.length;
      failed += r.failed.length;
      deleted += r.cleanup?.deleted ?? 0;
    } catch (e) {
      failed++;
      console.error(`[cron] user run failed: ${e instanceof Error ? e.name : typeof e}`);
    }
  }
  // Counts only: no user ids or financial details are logged or returned.
  return NextResponse.json({ status: "ok", users, backedUp, failed, deleted, skipped }, { headers: { "Cache-Control": "no-store" } });
}
