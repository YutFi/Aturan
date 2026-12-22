/**
 * Alerts: things worth a second look in what you have already paid.
 *
 * Everything here works from the person's own saved payments and bills. No outside service, no model.
 * Pure and deterministic, so it is easy to test.
 *
 * - Odd one out: a payment much bigger than that shop's usual amount.
 * - Double charge: the same shop and the same amount twice, minutes apart.
 * - Bill price rise: a bill's latest payment is more than the amount saved on the bill.
 *
 * Alerts are not stored. A payment only counts while it is recent, and a bill alert goes away once the
 * bill is updated to the new amount, so there is nothing to dismiss and nothing to clean up.
 */
import { UNKNOWN_MERCHANT } from "@/lib/categories";
import { merchantKeyOf } from "@/lib/categoriser";
import { dayKeyOf } from "@/lib/dates";
import { formatMoney, toCents } from "@/lib/money";
import { daysBetween, matchKeyOf, shortDate, type BillRow, type Frequency } from "@/lib/recurring";
import { spendingOnly, type ExpenseRow } from "@/lib/stats";

export type AlertKind = "odd-payment" | "double-charge" | "bill-price-up";

export type Alert = {
  /** Stable, so a list can key on it. */
  id: string;
  kind: AlertKind;
  title: string;
  text: string;
  /** Set when the alert is about one category, so the card can show its icon. */
  category?: string;
  /** Where to go to deal with it. */
  href?: string;
  /** The payment this is about, so one payment is never reported twice. */
  paymentId: string;
  /** When that payment was made. Alerts are listed newest first. */
  at: string;
};

/** Only payments from the last few days raise an alert; older ones are history. */
export const ALERT_WINDOW_DAYS = 7;
/** A shop needs this many earlier payments before we say what is "usual" there. */
export const MIN_PAST_PAYMENTS = 3;
/** "Much bigger" means at least this many times the usual amount... */
export const ODD_RATIO = 2.5;
/** ...and at least this much more, so RM2 vs RM5 is never news (RM20). */
export const ODD_MIN_EXTRA_CENTS = 2000;
/** The same shop and the same amount within this many minutes looks like a double charge. */
export const DOUBLE_CHARGE_MINUTES = 60;
/** Tiny amounts are not worth a warning (RM1). */
const DOUBLE_CHARGE_MIN_CENTS = 100;
/** A bill's latest payment must be this much higher, and this many cents higher (RM0.50), to count as a rise. */
export const PRICE_RISE_MIN_PERCENT = 3;
export const PRICE_RISE_MIN_CENTS = 50;
/** A payment more than this many times the bill is probably something else bought at the same shop. */
const PRICE_RISE_MAX_RATIO = 3;
/** How recent a bill's latest payment must be, per frequency. */
const BILL_LOOKBACK_DAYS: Record<Frequency, number> = { weekly: 14, monthly: 45, yearly: 400 };

const MINUTE = 60_000;
const DAY = 86_400_000;

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function timeOf(r: Pick<ExpenseRow, "transaction_date">): number {
  return Date.parse(r.transaction_date);
}

function realMerchant(r: ExpenseRow): string | null {
  if (!r.merchant || r.merchant === UNKNOWN_MERCHANT) return null;
  const key = merchantKeyOf(r.merchant);
  return key.length >= 2 ? key : null;
}

/** Groups spending by shop and currency, oldest first. */
function groupByShop(rows: ExpenseRow[]): Map<string, ExpenseRow[]> {
  const groups = new Map<string, ExpenseRow[]>();
  for (const r of spendingOnly(rows)) {
    const key = realMerchant(r);
    if (!key) continue;
    const g = `${key}|${r.currency}`;
    const list = groups.get(g);
    if (list) list.push(r);
    else groups.set(g, [r]);
  }
  for (const list of groups.values()) list.sort((a, b) => timeOf(a) - timeOf(b) || a.id.localeCompare(b.id));
  return groups;
}

// ---------------------------------------------------------------- double charge

/** The later payment of each pair: same shop, same amount, minutes apart. */
export function findDoubleCharges(rows: ExpenseRow[], timeZone: string, now: number): Alert[] {
  const out: Alert[] = [];
  const since = now - ALERT_WINDOW_DAYS * DAY;
  for (const list of groupByShop(rows).values()) {
    for (let i = 1; i < list.length; i++) {
      const row = list[i], before = list[i - 1];
      if (timeOf(row) < since) continue;
      const cents = toCents(row.amount);
      if (cents < DOUBLE_CHARGE_MIN_CENTS || cents !== toCents(before.amount)) continue;
      const minutes = Math.round((timeOf(row) - timeOf(before)) / MINUTE);
      if (minutes > DOUBLE_CHARGE_MINUTES) continue;
      const apart = minutes <= 0 ? "at the same time" : minutes === 1 ? "1 minute apart" : `${minutes} minutes apart`;
      out.push({
        id: `double-charge:${row.id}`, kind: "double-charge", category: row.category, paymentId: row.id, at: row.transaction_date,
        title: "Possible double charge",
        text: `You paid ${formatMoney(cents, row.currency)} to ${row.merchant.trim()} twice on ${shortDate(dayKeyOf(row.transaction_date, timeZone))}, ${apart}. If that was not on purpose, ask the shop or your bank.`,
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------- odd one out

/** A recent payment far above what that shop usually charges. Needs a few earlier payments to compare. */
export function findOddPayments(rows: ExpenseRow[], timeZone: string, now: number): Alert[] {
  const out: Alert[] = [];
  const since = now - ALERT_WINDOW_DAYS * DAY;
  for (const list of groupByShop(rows).values()) {
    for (let i = MIN_PAST_PAYMENTS; i < list.length; i++) {
      const row = list[i];
      if (timeOf(row) < since) continue;
      const past = list.slice(0, i).map((r) => toCents(r.amount)).filter((c) => c > 0);
      if (past.length < MIN_PAST_PAYMENTS) continue;
      const usual = median(past);
      const cents = toCents(row.amount);
      if (usual <= 0 || cents < usual * ODD_RATIO || cents - usual < ODD_MIN_EXTRA_CENTS) continue;
      const times = Math.round((cents / usual) * 10) / 10;
      out.push({
        id: `odd-payment:${row.id}`, kind: "odd-payment", category: row.category, paymentId: row.id, at: row.transaction_date,
        title: `Bigger than usual at ${row.merchant.trim()}`,
        text: `You paid ${formatMoney(cents, row.currency)} on ${shortDate(dayKeyOf(row.transaction_date, timeZone))}, about ${times} times the ${formatMoney(Math.round(usual), row.currency)} you usually pay there. Worth a quick check.`,
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------- bill price rise

/**
 * Active bills whose latest payment is higher than the amount saved on the bill. Updating the bill to
 * the new amount clears the alert.
 */
export function findBillPriceRises(bills: BillRow[], rows: ExpenseRow[], timeZone: string, today: string): Alert[] {
  const spending = spendingOnly(rows);
  const out: Alert[] = [];
  for (const bill of bills) {
    if (bill.status !== "active" || !bill.match_key) continue;
    let latest: ExpenseRow | null = null;
    for (const r of spending) {
      if (r.currency !== bill.currency || matchKeyOf(r.merchant) !== bill.match_key) continue;
      if (!latest || timeOf(r) > timeOf(latest) || (timeOf(r) === timeOf(latest) && r.id > latest.id)) latest = r;
    }
    if (!latest) continue;
    const paidOn = dayKeyOf(latest.transaction_date, timeZone);
    const age = daysBetween(paidOn, today);
    if (age < 0 || age > BILL_LOOKBACK_DAYS[bill.frequency]) continue;

    const saved = toCents(bill.amount);
    const paid = toCents(latest.amount);
    const rise = paid - saved;
    if (saved <= 0 || rise < PRICE_RISE_MIN_CENTS || rise * 100 < saved * PRICE_RISE_MIN_PERCENT || paid > saved * PRICE_RISE_MAX_RATIO) continue;

    out.push({
      id: `bill-price-up:${bill.id}`, kind: "bill-price-up", category: bill.category, paymentId: latest.id, href: `/bills?edit=${encodeURIComponent(bill.id)}`, at: latest.transaction_date,
      title: `${bill.name} went up`,
      text: `Your last payment on ${shortDate(paidOn)} was ${formatMoney(paid, bill.currency)}, ${formatMoney(rise, bill.currency)} more than the ${formatMoney(saved, bill.currency)} saved on this bill. Update the bill so your reminders and monthly total stay right.`,
    });
  }
  return out;
}

// ---------------------------------------------------------------- all together

export type AlertInput = {
  rows: ExpenseRow[];
  bills: BillRow[];
  timeZone: string;
  /** Milliseconds since 1970 (see lib/clock.ts). */
  now: number;
};

/**
 * Every alert, newest first. A payment is never reported twice: a bill that went up is reported as
 * the bill, and a double charge is reported as that, not also as "bigger than usual".
 */
export function buildAlerts({ rows, bills, timeZone, now }: AlertInput): Alert[] {
  const prices = findBillPriceRises(bills, rows, timeZone, dayKeyOf(now, timeZone));
  const doubles = findDoubleCharges(rows, timeZone, now);
  const reported = new Set([...prices, ...doubles].map((a) => a.paymentId));
  const odd = findOddPayments(rows, timeZone, now).filter((a) => !reported.has(a.paymentId));
  return [...doubles, ...odd, ...prices].sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id));
}
