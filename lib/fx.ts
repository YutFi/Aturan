/**
 * Exchange rates. Aturan only shows ringgit: anything paid or received in another currency is
 * converted to MYR when it is saved (by the database, using the table that the daily job fills).
 *
 * Rates come from Frankfurter (https://frankfurter.dev), a free, key-less service that republishes
 * the European Central Bank's daily reference rates. The values below are pure so they can be tested.
 */
import { CURRENCIES } from "@/lib/categories";

export const FRANKFURTER_URL = "https://api.frankfurter.dev/v1/latest";

/** Currencies a rate is fetched for: everything we accept except ringgit itself. */
export const FOREIGN_CURRENCIES = CURRENCIES.filter((c) => c !== "MYR");

export type FxSource = "frankfurter" | "fallback";

export type FetchedRates = {
  /** The day the rates are for (the ECB publishes on working days). */
  date: string;
  /** Ringgit one unit of each currency is worth. */
  myrPerUnit: Record<string, number>;
};

/** Address for one request asking "how much of each currency is RM1?". */
export function ratesUrl(currencies: readonly string[] = FOREIGN_CURRENCIES): string {
  return `${FRANKFURTER_URL}?base=MYR&symbols=${currencies.join(",")}`;
}

/**
 * Reads Frankfurter's answer (units of each currency per RM1) and flips it to ringgit per unit.
 * Returns null for anything that is not a complete, sensible answer, so a bad response is never stored.
 */
export function parseRatesResponse(json: unknown, wanted: readonly string[] = FOREIGN_CURRENCIES): FetchedRates | null {
  if (!json || typeof json !== "object") return null;
  const o = json as { base?: unknown; date?: unknown; rates?: unknown };
  if (o.base !== "MYR" || typeof o.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(o.date)) return null;
  if (!o.rates || typeof o.rates !== "object") return null;
  const perMyr = o.rates as Record<string, unknown>;
  const myrPerUnit: Record<string, number> = {};
  for (const c of wanted) {
    const v = perMyr[c];
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) continue; // skip a currency the service lacks
    const flipped = 1 / v;
    if (Number.isFinite(flipped) && flipped > 0) myrPerUnit[c] = Number(flipped.toPrecision(8));
  }
  // Better to keep yesterday's complete set than store a half-empty one.
  return Object.keys(myrPerUnit).length >= Math.ceil(wanted.length / 2) ? { date: o.date, myrPerUnit } : null;
}

/** Fetches today's rates. Throws a short, safe message on any failure. */
export async function fetchRates(fetcher: typeof fetch = fetch, timeoutMs = 10_000): Promise<FetchedRates> {
  const res = await fetcher(ratesUrl(), { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
  if (!res.ok) throw new Error(`rate service answered ${res.status}`);
  const parsed = parseRatesResponse(await res.json());
  if (!parsed) throw new Error("rate service answer was not usable");
  return parsed;
}

export type ConvertedRow = {
  original_amount?: string | number | null;
  original_currency?: string | null;
  fx_rate?: string | number | null;
  fx_rate_date?: string | null;
  fx_source?: string | null;
};

/** Is this a row that was converted from another currency? */
export function isConverted(r: ConvertedRow): boolean {
  return Boolean(r.original_currency && r.original_amount != null && r.fx_rate != null);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDay = (iso: string) => { const [, m, d] = iso.split("-").map(Number); return m && d ? `${d} ${MONTHS[m - 1]}` : iso; };

/** "USD 9.99 at 4.4000 on 21 Dec" or, for a built-in rate, "... (approximate rate)". */
export function conversionNote(r: ConvertedRow): string | null {
  if (!isConverted(r)) return null;
  const amount = Number(r.original_amount).toFixed(2);
  const rate = Number(r.fx_rate);
  const shown = rate >= 1 ? rate.toFixed(4) : rate.toPrecision(3);
  const day = r.fx_rate_date ? ` on ${shortDay(r.fx_rate_date)}` : "";
  return `${r.original_currency} ${amount} at ${shown}${day}${r.fx_source === "fallback" ? " (approximate rate)" : ""}`;
}

export type RateStatus = { state: "live" | "stale" | "approximate"; text: string };

/**
 * Tells Settings how fresh the rates are. Rates are daily, so a weekend gap is normal; more than
 * 4 days without a new one means the daily job is failing and the app is using older rates.
 */
export function rateStatus(latest: { rate_date: string; source: string } | null, nowMs: number): RateStatus {
  if (!latest) return { state: "approximate", text: "No exchange rates saved yet. Other currencies use approximate built-in rates." };
  if (latest.source === "fallback") {
    return { state: "approximate", text: `Using approximate built-in rates (${shortDay(latest.rate_date)}) until the next daily update.` };
  }
  const ageDays = Math.floor((nowMs - Date.parse(`${latest.rate_date}T00:00:00Z`)) / 86_400_000);
  if (ageDays > 4) return { state: "stale", text: `Exchange rates are from ${shortDay(latest.rate_date)}. The daily update has not worked for ${ageDays} days, so the latest saved rates are being used.` };
  return { state: "live", text: `Exchange rates updated ${shortDay(latest.rate_date)} (European Central Bank, via Frankfurter).` };
}
