/**
 * Calendar helpers that always work in the user's time zone (default Asia/Kuala_Lumpur),
 * so "today" and "this month" match what the person sees on their phone, not the server.
 */
import { zonedTimeToIso } from "@/lib/parser";

export const DEFAULT_TIME_ZONE = "Asia/Kuala_Lumpur";

type Parts = { year: number; month: number; day: number; weekday: number };

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const WEEKDAY_LABELS = WEEKDAYS;
export const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

const dtfCache = new Map<string, Intl.DateTimeFormat>();
function dtf(timeZone: string) {
  let f = dtfCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric", day: "numeric", weekday: "short" });
    dtfCache.set(timeZone, f);
  }
  return f;
}

export function safeTimeZone(timeZone: string | null | undefined): string {
  if (!timeZone) return DEFAULT_TIME_ZONE;
  try {
    dtf(timeZone);
    return timeZone;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

export function partsInZone(date: Date | string | number, timeZone: string): Parts {
  const parts = dtf(timeZone).formatToParts(new Date(date));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    weekday: WEEKDAYS.indexOf(get("weekday") as (typeof WEEKDAYS)[number]),
  };
}

export type YearMonth = { year: number; month: number };

export function currentYearMonth(now: Date | number, timeZone: string): YearMonth {
  const { year, month } = partsInZone(now, timeZone);
  return { year, month };
}

export function addMonths(ym: YearMonth, delta: number): YearMonth {
  const index = ym.year * 12 + (ym.month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

export function monthKey(ym: YearMonth): string {
  return `${ym.year}-${String(ym.month).padStart(2, "0")}`;
}

export function monthKeyOf(date: Date | string | number, timeZone: string): string {
  const { year, month } = partsInZone(date, timeZone);
  return monthKey({ year, month });
}

export function dayKeyOf(date: Date | string | number, timeZone: string): string {
  const { year, month, day } = partsInZone(date, timeZone);
  return `${monthKey({ year, month })}-${String(day).padStart(2, "0")}`;
}

export function daysInMonth(ym: YearMonth): number {
  return new Date(Date.UTC(ym.year, ym.month, 0)).getUTCDate();
}

/** [start, end) of a calendar month as UTC ISO strings. */
export function monthRangeIso(ym: YearMonth, timeZone: string): { from: string; to: string } {
  const next = addMonths(ym, 1);
  return {
    from: zonedTimeToIso(ym.year, ym.month, 1, 0, 0, 0, timeZone) as string,
    to: zonedTimeToIso(next.year, next.month, 1, 0, 0, 0, timeZone) as string,
  };
}

/** [start, end) of the calendar day containing `now`. */
export function todayRangeIso(now: Date | number, timeZone: string): { from: string; to: string } {
  const { year, month, day } = partsInZone(now, timeZone);
  const from = zonedTimeToIso(year, month, day, 0, 0, 0, timeZone) as string;
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  const to = zonedTimeToIso(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), 0, 0, 0, timeZone) as string;
  return { from, to };
}

export function monthLabel(ym: YearMonth, withYear = false): string {
  const name = MONTH_LABELS[ym.month - 1];
  return withYear ? `${name} ${ym.year}` : name;
}

export const COMMON_TIME_ZONES = [
  "Asia/Kuala_Lumpur", "Asia/Singapore", "Asia/Jakarta", "Asia/Bangkok", "Asia/Manila",
  "Asia/Hong_Kong", "Asia/Tokyo", "Australia/Sydney", "Europe/London", "America/New_York", "UTC",
];
