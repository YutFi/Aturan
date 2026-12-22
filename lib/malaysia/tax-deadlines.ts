import { addDays, daysBetween, shortDate } from "@/lib/recurring";

/**
 * When Malaysian individuals file their income tax return (Borang BE / B) and pay any balance.
 *
 * LHDN sets these dates each year and has moved one before, so every date here is a default the person
 * can change. The balance of tax is due on the same day as the e-Filing deadline; late payment can attract
 * a 10% charge on the unpaid balance. Sources: LHDN filing pages and the Aturan research report (2026-12-20).
 */

export type FilingType = "employment" | "business";

export const FILING_LABELS: Record<FilingType, string> = {
  employment: "Employment income only (Form BE)",
  business: "Business income (Form B)",
};

export type DeadlineSet = {
  /** "expected": the usual date, not yet confirmed by LHDN for this year. */
  status: "confirmed" | "expected";
  /** e-Filing deadline for employment income only (e-BE). Paper form is 30 April. */
  employment: string;
  /** e-Filing deadline for business income (e-B). Paper form is 30 June. */
  business: string;
};

/** Keyed by Year of Assessment. A return for YA 2026 is filed in 2027. */
export const FILING_DEADLINES: Readonly<Record<number, DeadlineSet>> = {
  2025: { status: "expected", employment: "2026-05-15", business: "2026-07-15" },
  2026: { status: "expected", employment: "2027-05-15", business: "2027-07-15" },
};

/** Days before the due date that a reminder is sent (0 = on the day), then days after if it may still be open. */
export const REMINDER_DAYS_BEFORE = [30, 14, 7, 3, 0] as const;
export const REMINDER_DAYS_AFTER = [1, 7] as const;

export function defaultDeadline(year: number, type: FilingType): string | null {
  return FILING_DEADLINES[year]?.[type] ?? null;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
export function isIsoDay(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_DAY.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** The date to use: the person's own date when they set one, otherwise LHDN's usual date. */
export function effectiveDeadline(year: number, type: FilingType, override: string | null | undefined): string | null {
  return override && isIsoDay(override) ? override : defaultDeadline(year, type);
}

export type TaxReminder = {
  state: "later" | "soon" | "today" | "overdue" | "quiet";
  daysUntil: number;
  due: string;
  title: string;
  detail: string;
};

/**
 * What to tell the person today. Never says a return or payment is done: Aturan cannot know that, so
 * wording is "due on" and, afterwards, "was due on".
 */
export function taxReminder(year: number, due: string, today: string): TaxReminder {
  const daysUntil = daysBetween(today, due);
  const label = `Income tax for YA ${year}`;
  const date = shortDate(due, true);
  if (daysUntil > 30) return { state: "later", daysUntil, due, title: `${label} is due on ${date}`, detail: "Any tax balance is due the same day." };
  if (daysUntil > 0) {
    const when = daysUntil === 1 ? "tomorrow" : `in ${daysUntil} days`;
    return { state: "soon", daysUntil, due, title: `${label} is due on ${date}, ${when}`, detail: "File your return with LHDN MyTax. Any tax balance is due the same day." };
  }
  if (daysUntil === 0) return { state: "today", daysUntil, due, title: `${label} is due today, ${date}`, detail: "File your return with LHDN MyTax and pay any balance today." };
  if (daysUntil >= -30) {
    return { state: "overdue", daysUntil, due, title: `${label} was due on ${date}`, detail: "If you have not filed or paid yet, do it soon: a late-payment charge of 10% can apply to the unpaid balance." };
  }
  return { state: "quiet", daysUntil, due, title: `${label} was due on ${date}`, detail: "" };
}

/** Whether the dashboard should show the reminder prominently (within 30 days either side of the date). */
export function isReminderActive(r: TaxReminder): boolean {
  return r.state === "soon" || r.state === "today" || r.state === "overdue";
}

// ---------------------------------------------------------------- calendar file

const CRLF = "\r\n";
const compact = (day: string) => day.replaceAll("-", "");
const escapeText = (text: string) => text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Folds a content line at 73 characters, as RFC 5545 asks. Text here is plain ASCII. */
function fold(line: string): string {
  if (line.length <= 73) return line;
  const parts = [line.slice(0, 73)];
  for (let i = 73; i < line.length; i += 72) parts.push(` ${line.slice(i, i + 72)}`);
  return parts.join(CRLF);
}

/** 9 a.m. on the day: all-day events start at midnight, so alarms are set relative to that. */
function trigger(daysBefore: number): string {
  return daysBefore === 0 ? "PT9H" : `-P${daysBefore - 1}DT15H`;
}

function alarm(daysBefore: number, text: string): string[] {
  return ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escapeText(text)}`, `TRIGGER:${trigger(daysBefore)}`, "END:VALARM"];
}

/**
 * An .ics calendar file: one all-day event on the due date with alarms 30, 14, 7 and 3 days before and on the
 * day, plus two follow-up events (1 and 7 days after) that ask the person to check they filed and paid.
 * `nowIso` only sets the stamp, so the output is the same for the same inputs in tests.
 */
export function taxCalendar(year: number, due: string, nowIso: string): string {
  const stamp = nowIso.replace(/[-:]/g, "").replace(/\.\d+/, "").slice(0, 15) + "Z";
  const date = shortDate(due, true);
  const label = `Income tax YA ${year}`;
  const note = "File your income tax return with LHDN MyTax. Any tax balance is due the same day, and a late-payment charge can apply. LHDN can change the date, so check hasil.gov.my. Aturan cannot tell whether you have filed or paid.";
  const lines: string[] = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Aturan//Income tax reminder//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];

  const event = (uid: string, day: string, summary: string, description: string, alarms: string[][]) => {
    lines.push("BEGIN:VEVENT", `UID:${uid}@aturan`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${compact(day)}`, `DTEND;VALUE=DATE:${compact(addDays(day, 1))}`,
      `SUMMARY:${escapeText(summary)}`, `DESCRIPTION:${escapeText(description)}`, "TRANSP:TRANSPARENT");
    for (const a of alarms) lines.push(...a);
    lines.push("END:VEVENT");
  };

  event(`tax-ya${year}-due-${due}`, due, `${label}: due on ${date}`, note,
    REMINDER_DAYS_BEFORE.map((n) => alarm(n, n === 0 ? `${label} is due today` : `${label} is due on ${date}, in ${n} days`)));
  for (const n of REMINDER_DAYS_AFTER) {
    const day = addDays(due, n);
    event(`tax-ya${year}-after-${n}-${due}`, day, `${label}: was due on ${date}, check you filed and paid`,
      `${note} If you already filed and paid, you can ignore this.`, [alarm(0, `${label} was due on ${date}. Check you have filed and paid.`)]);
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join(CRLF) + CRLF;
}
