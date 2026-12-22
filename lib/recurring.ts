/**
 * Recurring bills and subscriptions.
 *
 * Pure, so it is easy to test. Dates are calendar days ("2026-12-15") in the person's time zone.
 * - `detectRecurring` finds payments that repeat every week, month or year and suggests them as bills.
 * - `billSchedule` works out when a bill is next due. A payment that matches the bill moves it on to the
 *   next cycle by itself, so a paid bill never nags.
 */
import { UNKNOWN_MERCHANT } from "@/lib/categories";
import { dayKeyOf } from "@/lib/dates";
import { formatMoney, toCents } from "@/lib/money";
import { cleanShopName, shopKeyOf } from "@/lib/shop-name";
import { spendingOnly, type ExpenseRow } from "@/lib/stats";

export const FREQUENCIES = ["weekly", "monthly", "yearly"] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export const FREQUENCY_LABELS: Record<Frequency, string> = { weekly: "Every week", monthly: "Every month", yearly: "Every year" };
const FREQUENCY_WORD: Record<Frequency, string> = { weekly: "week", monthly: "month", yearly: "year" };

export type BillRow = {
  id: string;
  name: string;
  match_key: string | null;
  amount: string | number;
  currency: string;
  category: string;
  frequency: Frequency;
  /** "YYYY-MM-DD". */
  next_due: string;
  remind_days: number;
  status: "active" | "dismissed";
};

/** "Netflix.com  " and "NETFLIX.COM" are the same merchant. */
export function matchKeyOf(merchant: string): string {
  return merchant.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 120);
}

// ---------------------------------------------------------------- calendar days

function parseDay(key: string): { y: number; m: number; d: number } {
  const [y, m, d] = key.split("-").map(Number);
  return { y, m, d };
}
function dayKey(y: number, m: number, d: number) {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
function toUtc(key: string) {
  const { y, m, d } = parseDay(key);
  return Date.UTC(y, m - 1, d);
}
export function addDays(key: string, days: number): string {
  const t = new Date(toUtc(key) + days * 86_400_000);
  return dayKey(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
/** Whole days from `a` to `b` (positive when `b` is later). */
export function daysBetween(a: string, b: string): number {
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}
function addMonthsClamped(key: string, months: number): string {
  const { y, m, d } = parseDay(key);
  const index = y * 12 + (m - 1) + months;
  const ny = Math.floor(index / 12), nm = (index % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return dayKey(ny, nm, Math.min(d, last));
}
/** The same day one period later. 31 Jan + 1 month is 28 (or 29) Feb. */
export function addPeriod(key: string, frequency: Frequency, times = 1): string {
  if (frequency === "weekly") return addDays(key, 7 * times);
  return addMonthsClamped(key, frequency === "monthly" ? times : 12 * times);
}

const PERIOD_DAYS: Record<Frequency, { min: number; max: number }> = {
  weekly: { min: 6, max: 8 },
  monthly: { min: 26, max: 35 },
  yearly: { min: 350, max: 380 },
};
/** How early a payment can come and still count for the cycle it is due in. */
const EARLY_WINDOW: Record<Frequency, number> = { weekly: 2, monthly: 7, yearly: 21 };
/** How long after a missed due date we still think the bill is alive (for suggestions). */
const GRACE_DAYS: Record<Frequency, number> = { weekly: 4, monthly: 12, yearly: 30 };
/**
 * Everyday spending that often lands a month apart by chance (a favourite cafe, a fill-up). Two such
 * payments are not enough to call it a bill; three on a steady schedule are.
 */
const EVERYDAY_CATEGORIES = new Set(["Food & Drink", "Groceries", "Fuel", "Transport", "Tolls & Parking"]);

// ---------------------------------------------------------------- detection

export type Suggestion = {
  matchKey: string;
  name: string;
  amountCents: number;
  currency: string;
  category: string;
  frequency: Frequency;
  lastPaid: string;
  nextDue: string;
  /** How many matching payments were found. */
  count: number;
};

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * Finds payments to the same merchant, in the same currency, that repeat on a steady schedule with a
 * steady amount. `knownKeys` holds "matchKey|currency" for bills the person already has or dismissed.
 */
export function detectRecurring(rows: ExpenseRow[], timeZone: string, today: string, knownKeys: Set<string> = new Set()): Suggestion[] {
  const groups = new Map<string, ExpenseRow[]>();
  for (const r of spendingOnly(rows)) {
    if (!r.merchant || r.merchant === UNKNOWN_MERCHANT) continue;
    // Variants of one shop ("NETFLIX.COM 123", "Netflix") are one bill. Bills saved before shop names were
    // cleaned keep their old key, so that one still counts as already known.
    const key = shopKeyOf(r.merchant);
    if (!key) continue;
    const g = `${key}|${r.currency}`;
    if (knownKeys.has(g) || knownKeys.has(`${matchKeyOf(r.merchant)}|${r.currency}`)) continue;
    const list = groups.get(g);
    if (list) list.push(r);
    else groups.set(g, [r]);
  }

  const out: Suggestion[] = [];
  for (const [g, list] of groups) {
    // One payment per day: two coffees on the same day are not two cycles.
    const byDay = new Map<string, ExpenseRow>();
    for (const r of [...list].sort((a, b) => a.transaction_date.localeCompare(b.transaction_date))) byDay.set(dayKeyOf(r.transaction_date, timeZone), r);
    const days = [...byDay.keys()].sort();
    if (days.length < 2) continue;

    const gaps = days.slice(1).map((d, i) => daysBetween(days[i], d));
    const frequency = FREQUENCIES.find((f) => gaps.every((x) => x >= PERIOD_DAYS[f].min && x <= PERIOD_DAYS[f].max));
    if (!frequency) continue;
    // Two weekly payments can easily be a coincidence; ask for three.
    if (frequency === "weekly" && days.length < 3) continue;

    if (days.length === 2 && EVERYDAY_CATEGORIES.has(byDay.get(days[1])!.category)) continue;

    const amounts = days.map((d) => toCents(byDay.get(d)!.amount));
    const mid = median(amounts);
    const tolerance = days.length === 2 ? 0.1 : 0.2;
    if (mid <= 0 || amounts.some((a) => Math.abs(a - mid) > Math.max(mid * tolerance, 100))) continue;

    const lastPaid = days[days.length - 1];
    const nextDue = addPeriod(lastPaid, frequency);
    // Stopped long ago: probably cancelled.
    if (daysBetween(nextDue, today) > GRACE_DAYS[frequency]) continue;

    const latest = byDay.get(lastPaid)!;
    out.push({
      matchKey: g.slice(0, g.lastIndexOf("|")),
      name: cleanShopName(latest.merchant).slice(0, 80),
      amountCents: toCents(latest.amount),
      currency: latest.currency,
      category: latest.category,
      frequency,
      lastPaid,
      nextDue,
      count: days.length,
    });
  }
  return out.sort((a, b) => a.nextDue.localeCompare(b.nextDue) || a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------- schedule

export type BillSchedule = {
  /** When the bill is next due, after counting any matching payments. */
  due: string;
  /** Negative when late. */
  daysUntil: number;
  /** Most recent matching payment, if one was found. */
  lastPaid: string | null;
  dueSoon: boolean;
  overdue: boolean;
};

/** Payments that look like this bill: same merchant and currency, amount within 25% (bills change a little). */
function paymentsFor(bill: BillRow, rows: ExpenseRow[], timeZone: string): string[] {
  if (!bill.match_key) return [];
  const cents = toCents(bill.amount);
  return spendingOnly(rows)
    .filter((r) => r.currency === bill.currency && (shopKeyOf(r.merchant) === bill.match_key || matchKeyOf(r.merchant) === bill.match_key)
      && Math.abs(toCents(r.amount) - cents) <= Math.max(cents * 0.25, 100))
    .map((r) => dayKeyOf(r.transaction_date, timeZone))
    .sort();
}

export function billSchedule(bill: BillRow, rows: ExpenseRow[], timeZone: string, today: string): BillSchedule {
  let due = bill.next_due;
  let lastPaid: string | null = null;
  const early = EARLY_WINDOW[bill.frequency];
  for (const paid of paymentsFor(bill, rows, timeZone)) {
    if (paid < addDays(due, -early)) continue; // belongs to a cycle before this one
    // A payment pays the cycle it falls in; a very late one may skip cycles that were missed.
    let guard = 0;
    while (paid >= addDays(addPeriod(due, bill.frequency), -early) && guard++ < 520) due = addPeriod(due, bill.frequency);
    due = addPeriod(due, bill.frequency);
    lastPaid = paid;
  }
  const daysUntil = daysBetween(today, due);
  return { due, daysUntil, lastPaid, overdue: daysUntil < 0, dueSoon: daysUntil <= bill.remind_days };
}

// ---------------------------------------------------------------- words

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function shortDate(key: string, withYear = false): string {
  const { y, m, d } = parseDay(key);
  return `${d} ${MONTHS[m - 1]}${withYear ? ` ${y}` : ""}`;
}

/** "Due today", "Due tomorrow", "Due in 3 days", "Due on 15 Jan", "2 days late". */
export function dueText(s: Pick<BillSchedule, "due" | "daysUntil">): string {
  const n = s.daysUntil;
  if (n < 0) return n === -1 ? "1 day late" : `${-n} days late`;
  if (n === 0) return "Due today";
  if (n === 1) return "Due tomorrow";
  if (n <= 6) return `Due in ${n} days`;
  return `Due on ${shortDate(s.due)}`;
}

export function frequencyWord(f: Frequency): string {
  return FREQUENCY_WORD[f];
}

/** What a bill costs per month on average, in cents. */
export function monthlyCents(bill: Pick<BillRow, "amount" | "frequency">): number {
  const c = toCents(bill.amount);
  if (bill.frequency === "weekly") return Math.round((c * 52) / 12);
  if (bill.frequency === "yearly") return Math.round(c / 12);
  return c;
}

/** One friendly line for the dashboard reminder. */
export function reminderText(bill: Pick<BillRow, "name" | "amount" | "currency">, s: Pick<BillSchedule, "due" | "daysUntil">): string {
  const what = `${bill.name} (${formatMoney(toCents(bill.amount), bill.currency)})`;
  const n = s.daysUntil;
  if (n < 0) return `${what} was due on ${shortDate(s.due)}. Paid already? Tap Mark as paid.`;
  if (n === 0) return `${what} is due today.`;
  if (n === 1) return `${what} is due tomorrow.`;
  return `${what} is due in ${n} days, on ${shortDate(s.due)}.`;
}

// ---------------------------------------------------------------- page data

export type BillView = { bill: BillRow; schedule: BillSchedule };

export type BillsOverview = {
  /** Active bills, soonest first. */
  bills: BillView[];
  /** Bills due within their reminder window, or late. */
  dueSoon: BillView[];
  suggestions: Suggestion[];
  /** Bills the person said are "not a bill". */
  dismissed: BillRow[];
  /** Average cost per month, per currency (never added across currencies). */
  monthlyByCurrency: Array<{ currency: string; cents: number }>;
};

export function billsOverview(rows: BillRow[], expenses: ExpenseRow[], timeZone: string, today: string): BillsOverview {
  const active = rows.filter((b) => b.status === "active");
  const bills = active
    .map((bill) => ({ bill, schedule: billSchedule(bill, expenses, timeZone, today) }))
    .sort((a, b) => a.schedule.due.localeCompare(b.schedule.due) || a.bill.name.localeCompare(b.bill.name));
  const known = new Set(rows.filter((b) => b.match_key).map((b) => `${b.match_key}|${b.currency}`));
  const totals = new Map<string, number>();
  for (const b of active) totals.set(b.currency, (totals.get(b.currency) ?? 0) + monthlyCents(b));
  return {
    bills,
    dueSoon: bills.filter((v) => v.schedule.dueSoon),
    suggestions: detectRecurring(expenses, timeZone, today, known),
    dismissed: rows.filter((b) => b.status === "dismissed"),
    monthlyByCurrency: [...totals.entries()].map(([currency, cents]) => ({ currency, cents })).sort((a, b) => b.cents - a.cents),
  };
}
