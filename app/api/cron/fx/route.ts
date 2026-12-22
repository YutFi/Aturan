import { timingSafeEqual } from "node:crypto";
import { NextResponse, connection } from "next/server";
import { FOREIGN_CURRENCIES, fetchRates } from "@/lib/fx";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 30;

function authorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Scheduled by Vercel Cron (see vercel.json; cron only runs on Production). Saves today's exchange
 * rates, then re-prices anything that was converted with a built-in approximate rate. If the rate
 * service is down nothing is changed: conversions keep using the latest rates already saved.
 */
export async function GET(request: Request) {
  await connection();
  if (!authorised(request)) return NextResponse.json({ status: "unauthorized" }, { status: 401 });

  let fetched;
  try {
    fetched = await fetchRates();
  } catch (e) {
    console.error(`[cron-fx] fetch failed: ${e instanceof Error ? e.message.slice(0, 80) : typeof e}`);
    return NextResponse.json({ status: "fetch_failed", usingSavedRates: true }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }

  const admin = createAdminClient();
  const rows = FOREIGN_CURRENCIES.filter((c) => fetched.myrPerUnit[c] !== undefined).map((c) => ({
    currency: c, rate_date: fetched.date, myr_per_unit: fetched.myrPerUnit[c], source: "frankfurter", fetched_at: new Date().toISOString(),
  }));
  const saved = await admin.from("fx_rates").upsert(rows, { onConflict: "currency,rate_date" });
  if (saved.error) {
    console.error("[cron-fx] could not save rates");
    return NextResponse.json({ status: "error" }, { status: 500 });
  }
  const repriced = await admin.rpc("reprice_fallback_expenses");
  return NextResponse.json(
    { status: "ok", date: fetched.date, currencies: rows.length, repriced: repriced.error ? null : repriced.data },
    { headers: { "Cache-Control": "no-store" } },
  );
}
