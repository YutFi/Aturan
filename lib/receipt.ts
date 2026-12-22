/**
 * Reads the text of a photographed receipt (as produced by OCR) and picks out the total, the shop and the date.
 *
 * Pure TypeScript, no network. It never invents data: when something is not in the text it is null,
 * and the app makes the person confirm the amount before anything is saved. OCR makes mistakes
 * (an "8" for a "0", a total split from its label), so this returns the other plausible amounts too.
 */
import { CURRENCIES, CATEGORIES, type Category, type SupportedCurrency } from "@/lib/categories";
import { brandFromName } from "@/lib/brands";
import { categorise, findDate } from "@/lib/parser";

export type ReceiptParse = {
  /** Best guess at what was paid, as "12.30", or null when no amount could be found. */
  total: string | null;
  /** Other plausible amounts, best first, without the total itself. Lets a person fix a misread in one tap. */
  alternatives: string[];
  currency: SupportedCurrency | null;
  merchant: string | null;
  category: Category;
  /** ISO timestamp from the receipt, or null when none was readable (or it looked wrong). */
  date: string | null;
  /** high: a "grand total" style label. medium: a plain "total". low: a guess from the amounts alone. */
  confidence: "high" | "medium" | "low";
};

export type ReceiptOptions = { timeZone?: string; now?: Date };

type Cand = { cents: number; line: number; weight: number };

const AMOUNT_RE = /(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d+)\s?[.,]\s?(\d{2})(?!\d)/g;

// Weights: how likely an amount on a line with this label is the money actually paid.
const STRONG_TOTAL = /\b(?:grand\s*total|total\s*due|amount\s*due|total\s*payable|payable|net\s*(?:total|amount|payable)|jumlah\s*(?:besar|bayaran|perlu\s*dibayar)|amount\s*to\s*pay|total\s*amount|rounded\s*total|total\s*\(?\s*rounded|total\s*(?:incl|inc)\b|total\s*\(?\s*(?:rm|myr)\b|total\s*sales?)/i;
const PLAIN_TOTAL = /\b(?:total|jumlah)\b/i;
// Lines whose amount is NOT the total, even if the word "total" is on them.
const NOT_TOTAL =
  /\b(?:sub\s*-?\s*total|total\s*(?:qty|quantity|item|items|saving|savings|discount|disc|tax|sst|gst|excl|exc)\b|excl|exclusive|rounding|round\s*adj|adj\b|cash|tunai|change|baki|balance|tender(?:ed)?|received|point|points|mata|voucher|discount|diskaun|disc\b|service\s*charge|svc|sst|gst|tax|cukai|qty|quantity|saving|you\s*save|deposit|tips?)\b/i;
const PAID_LINE = /\b(?:paid|payment|bayar|visa|master\s*card|mastercard|debit|credit|card|tng|e-?wallet|qr|duitnow|grabpay|boost|shopeepay)\b/i;
const ROUNDING_LINE = /\b(?:rounding|round\s*adj|rounding\s*adj(?:ustment)?)\b/i;

/** Fix typical OCR letter-for-digit mix-ups inside things that look like amounts ("1O.5O" -> "10.50"). */
function fixDigitTypos(line: string): string {
  return line.replace(/[0-9OoDQlIiSsBZ|]{1,}\s?[.,]\s?[0-9OoDQlIiSsBZ|]{2}(?![0-9A-Za-z])/g, (token) => {
    if (!/\d/.test(token)) return token; // all letters: not an amount
    return token.replace(/[OoDQ]/g, "0").replace(/[lIi|]/g, "1").replace(/[Ss]/g, "5").replace(/B/g, "8").replace(/Z/g, "2");
  });
}

function amountsOn(line: string): number[] {
  const out: number[] = [];
  for (const m of fixDigitTypos(line).matchAll(AMOUNT_RE)) {
    const whole = m[1].replace(/,/g, "");
    if (whole.length > 7) continue; // not money (phone number, barcode)
    out.push(Number(whole) * 100 + Number(m[2]));
  }
  return out;
}

function toDecimal(cents: number): string {
  return (cents / 100).toFixed(2);
}

function detectCurrency(text: string): SupportedCurrency | null {
  if (/\b(?:rm|myr)\s*\d|\d\s*(?:rm|myr)\b|\(\s*rm\s*\)|\bringgit\b/i.test(text)) return "MYR";
  if (/\bsgd\b|\bs\$\s*\d/i.test(text)) return "SGD";
  if (/\busd\b|\bus\$\s*\d/i.test(text)) return "USD";
  if (/\bidr\b|\brp\.?\s*\d/i.test(text)) return "IDR";
  return null;
}

// ---------------------------------------------------------------------------
// Total
// ---------------------------------------------------------------------------

function findTotals(lines: string[]): { total: number | null; alternatives: number[]; confidence: ReceiptParse["confidence"] } {
  const cands: Cand[] = [];
  let rounding = 0;

  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    let amounts = amountsOn(line);
    // "TOTAL" on one line and its amount alone on the next.
    if (amounts.length === 0 && (STRONG_TOTAL.test(line) || PLAIN_TOTAL.test(line)) && !NOT_TOTAL.test(line) && i + 1 < lines.length) {
      const next = lines[i + 1].trim();
      const nextAmounts = amountsOn(next);
      if (nextAmounts.length === 1 && next.replace(/[^A-Za-z]/g, "").length <= 3) amounts = nextAmounts;
    }
    if (amounts.length === 0) return;

    if (ROUNDING_LINE.test(line)) {
      const c = amounts[amounts.length - 1];
      if (c > 0 && c <= 4) rounding = /-/.test(line) ? -c : c;
      return;
    }
    // The rightmost amount on a line is the line's value ("QTY 2  @ 5.00   10.00").
    const cents = amounts[amounts.length - 1];
    if (cents <= 0) return;

    const labelledTotal = STRONG_TOTAL.test(line) && !/\bsub\s*-?\s*total\b|excl/i.test(line);
    let weight: number;
    if (labelledTotal) weight = 100;
    else if (PLAIN_TOTAL.test(line) && !NOT_TOTAL.test(line)) weight = 80;
    else if (NOT_TOTAL.test(line)) weight = 0; // change, cash, tax, subtotal ...
    else if (PAID_LINE.test(line)) weight = 30; // "VISA 12.30": usually equals the total
    else weight = 10; // an item line
    cands.push({ cents, line: i, weight });
  });

  if (cands.length === 0) return { total: null, alternatives: [], confidence: "low" };

  // Highest weight wins; among equals the lowest on the receipt wins (the final "total" comes after the sub-lines).
  const ranked = [...cands].sort((a, b) => b.weight - a.weight || b.line - a.line);
  let pick = ranked[0];
  let confidence: ReceiptParse["confidence"] = pick.weight >= 100 ? "high" : pick.weight >= 80 ? "medium" : "low";

  if (pick.weight < 80) {
    // No label found: the biggest amount that is not a cash/change/tax line is the best guess.
    const usable = cands.filter((c) => c.weight >= 10);
    if (usable.length > 0) pick = [...usable].sort((a, b) => b.cents - a.cents || b.line - a.line)[0];
    else return { total: null, alternatives: [...new Set(cands.map((c) => c.cents))], confidence: "low" };
    confidence = "low";
  }

  const alt: number[] = [];
  const push = (c: number) => { if (c > 0 && c !== pick.cents && !alt.includes(c)) alt.push(c); };
  // Malaysian receipts round to the nearest 5 sen: the cash paid is the total plus the rounding line.
  if (rounding !== 0) push(pick.cents + rounding);
  for (const c of ranked) if (c.weight >= 30) push(c.cents);
  // Other labelled totals first, then other amounts, largest first.
  for (const c of [...cands].filter((c) => c.weight >= 10).sort((a, b) => b.cents - a.cents)) push(c.cents);

  return { total: pick.cents, alternatives: alt.slice(0, 4), confidence };
}

// ---------------------------------------------------------------------------
// Merchant
// ---------------------------------------------------------------------------

const NOT_MERCHANT =
  /\b(?:tel|telephone|fax|phone|hp|gst|sst|tax\s*invoice|invoice|receipt|resit|cashier|kasir|jalan|jln|lorong|persiaran|taman|bandar|lot\s*\d|no\.?\s*\d|reg(?:istration)?|co\.?\s*no|company\s*no|www|http|email|e-?mail|table|order|date|time|bil|welcome|thank|terima\s*kasih|copy|customer|duplicate|reprint|wifi|password)\b|@|\d{5,}/i;
const SUFFIX = /\b(?:sdn\.?\s*bhd\.?|bhd\.?|berhad|pte\.?\s*ltd\.?|ltd\.?|enterprise|trading|\(?\s*\d{5,}\s*-?\s*[a-z]?\s*\)?)\b/gi;

function cleanLine(line: string): string {
  return line.replace(/[^A-Za-z0-9&'’.,\-\/() ]+/g, " ").replace(/\s+/g, " ").trim();
}

function findMerchant(lines: string[]): string | null {
  const head = lines.slice(0, 10).map(cleanLine).filter((l) => l.length > 0);
  // A shop we already know by name (McDonald's, 99 Speedmart ...) gets its proper spelling.
  for (const l of head) {
    const brand = brandFromName(l);
    if (brand && brand.kind === "merchant") return brand.name;
  }
  for (const l of head) {
    const letters = l.replace(/[^A-Za-z]/g, "").length;
    const visible = l.replace(/\s/g, "").length;
    if (letters < 3 || letters / visible < 0.6) continue;
    if (NOT_MERCHANT.test(l)) continue;
    if (amountsOn(l).length > 0) continue;
    const name = l.replace(SUFFIX, "").replace(/[\s,.\-]+$/g, "").replace(/\s+/g, " ").trim();
    if (name.replace(/[^A-Za-z]/g, "").length >= 3) return name.slice(0, 80);
  }
  return null;
}

// ---------------------------------------------------------------------------
// Date
// ---------------------------------------------------------------------------

function findReceiptDate(text: string, timeZone: string, now: Date): string | null {
  const { iso, hadTime } = findDate(text, timeZone);
  if (!iso) return null;
  let ms = Date.parse(iso);
  // A receipt from the future or from years ago is almost certainly an OCR misread.
  if (ms > now.getTime() + 36 * 3600_000 || ms < now.getTime() - 400 * 24 * 3600_000) return null;
  if (!hadTime) ms += 12 * 3600_000; // no time printed: noon, so the day is right in any time zone
  return new Date(Math.min(ms, now.getTime())).toISOString();
}

// ---------------------------------------------------------------------------

export function parseReceipt(ocrText: string, options: ReceiptOptions = {}): ReceiptParse {
  const timeZone = options.timeZone ?? "Asia/Kuala_Lumpur";
  const now = options.now ?? new Date();
  const text = ocrText.normalize("NFKC").replace(/\r/g, "");
  const lines = text.split("\n");

  const totals = findTotals(lines);
  const merchant = findMerchant(lines);
  const category: Category = merchant ? categorise(merchant, text) : "Other";

  return {
    total: totals.total === null ? null : toDecimal(totals.total),
    alternatives: totals.alternatives.map(toDecimal),
    currency: detectCurrency(text),
    merchant,
    category: (CATEGORIES as readonly string[]).includes(category) ? category : "Other",
    date: findReceiptDate(text, timeZone, now),
    confidence: totals.total === null ? "low" : totals.confidence,
  };
}

/** Kept so callers can confirm a currency code is one the app supports. */
export function isSupportedCurrency(code: string | null): code is SupportedCurrency {
  return code !== null && (CURRENCIES as readonly string[]).includes(code);
}
