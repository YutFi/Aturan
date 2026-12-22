import { describe, expect, it } from "vitest";
import {
  REMINDER_DAYS_AFTER, REMINDER_DAYS_BEFORE, defaultDeadline, effectiveDeadline, isIsoDay, isReminderActive, taxCalendar, taxReminder,
} from "@/lib/malaysia/tax-deadlines";
import { inputFromRow, rowFromInput, type TaxProfileRow } from "@/lib/malaysia/tax-profile";
import { estimateTax } from "@/lib/malaysia/income-tax";
import { YA2025 } from "@/lib/malaysia/tax-data";

// Synthetic data only.
describe("filing dates", () => {
  it("has usual e-Filing dates per year and lets the person override them", () => {
    expect(defaultDeadline(2026, "employment")).toBe("2027-05-15");
    expect(defaultDeadline(2026, "business")).toBe("2027-07-15");
    expect(defaultDeadline(2099, "employment")).toBeNull();
    expect(effectiveDeadline(2026, "employment", "2027-06-30")).toBe("2027-06-30");
    expect(effectiveDeadline(2026, "employment", null)).toBe("2027-05-15");
    expect(effectiveDeadline(2026, "employment", "not a date")).toBe("2027-05-15");
  });
  it("checks calendar days properly", () => {
    expect(isIsoDay("2027-05-15")).toBe(true);
    expect(isIsoDay("2027-02-30")).toBe(false);
    expect(isIsoDay("15/05/2027")).toBe(false);
    expect(isIsoDay(undefined)).toBe(false);
  });
  it("uses the agreed reminder offsets", () => {
    expect([...REMINDER_DAYS_BEFORE]).toEqual([30, 14, 7, 3, 0]);
    expect([...REMINDER_DAYS_AFTER]).toEqual([1, 7]);
  });
});

describe("reminder wording", () => {
  const due = "2027-05-15";
  it("stays quiet-but-informative far ahead", () => {
    const r = taxReminder(2026, due, "2027-01-10");
    expect(r.state).toBe("later");
    expect(isReminderActive(r)).toBe(false);
    expect(r.title).toBe("Income tax for YA 2026 is due on 15 May 2027");
  });
  it("starts 30 days before and counts down", () => {
    expect(taxReminder(2026, due, "2027-04-15")).toMatchObject({ state: "soon", daysUntil: 30 });
    expect(taxReminder(2026, due, "2027-05-14").title).toContain("tomorrow");
    expect(taxReminder(2026, due, "2027-05-05").title).toBe("Income tax for YA 2026 is due on 15 May 2027, in 10 days");
  });
  it("says due today on the day", () => {
    const r = taxReminder(2026, due, due);
    expect(r.state).toBe("today");
    expect(isReminderActive(r)).toBe(true);
  });
  it("never claims it is paid after the date, and goes quiet after a month", () => {
    const late = taxReminder(2026, due, "2027-05-16");
    expect(late.state).toBe("overdue");
    expect(late.title).toBe("Income tax for YA 2026 was due on 15 May 2027");
    expect(late.detail).toMatch(/if you have not filed or paid/i);
    expect(`${late.title} ${late.detail}`).not.toMatch(/\bpaid\b(?! yet)/i);
    expect(taxReminder(2026, due, "2027-06-14").state).toBe("overdue");
    expect(taxReminder(2026, due, "2027-06-15").state).toBe("quiet");
  });
});

describe("calendar file", () => {
  const ics = taxCalendar(2026, "2027-05-15", "2026-12-22T07:30:00.000Z");
  it("is a well formed calendar with CRLF line ends", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    for (const line of ics.split("\r\n")) expect(line.length).toBeLessThanOrEqual(75);
    // Unfolding gives back the long description in each of the three events.
    expect(ics.replace(/\r\n /g, "").match(/Aturan cannot tell whether you have filed or paid\./g)?.length).toBe(3);
    expect(ics).toContain("DTSTAMP:20261222T073000Z");
  });
  it("has the due date event with five alarms and two follow-ups", () => {
    expect((ics.match(/BEGIN:VEVENT/g) ?? []).length).toBe(3);
    expect(ics).toContain("DTSTART;VALUE=DATE:20270515");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270516");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270522");
    expect((ics.match(/BEGIN:VALARM/g) ?? []).length).toBe(7);
    // 30, 14, 7 and 3 days before at 9 a.m., and 9 a.m. on the day.
    for (const t of ["-P29DT15H", "-P13DT15H", "-P6DT15H", "-P2DT15H", "PT9H"]) expect(ics).toContain(`TRIGGER:${t}`);
  });
  it("uses due on / was due on wording and does not claim anything is paid", () => {
    const text = ics.replace(/\r\n /g, "");
    expect(text).toContain("SUMMARY:Income tax YA 2026: due on 15 May 2027");
    expect(text).toContain("was due on 15 May 2027\\, check you filed and paid");
    expect(text).toContain("Aturan cannot tell whether you have filed or paid");
  });
  it("is the same for the same inputs", () => {
    expect(taxCalendar(2026, "2027-05-15", "2026-12-22T07:30:00.000Z")).toBe(ics);
  });
});

describe("saved figures", () => {
  const row: TaxProfileRow = {
    ya: 2026, income: "84000.00", tax_paid: 3000, other_deductions: "0", zakat: "250.50", spouse: true, disabled: false, kids: 2, kids_ed: 0,
    claims: { epf: 4000, lifestyle: 2500.5 }, filing_type: "employment", deadline: null, reminders_on: true, filed: false,
  };
  it("turns a saved row into calculator input", () => {
    const input = inputFromRow(row);
    expect(input).toMatchObject({ incomeCents: 8_400_000, taxPaidCents: 300_000, zakatCents: 25_050, hasSpouseRelief: true, childrenUnder18: 2 });
    expect(input.reliefClaimsCents).toEqual({ epf: 400_000, lifestyle: 250_050 });
    expect(estimateTax(input, YA2025).chargeableCents).toBeGreaterThan(0);
  });
  it("round-trips through the row writer", () => {
    const written = rowFromInput(inputFromRow(row), { ya: 2026, filingType: "employment", deadline: "2027-06-01", remindersOn: true, filed: false });
    expect(written).toMatchObject({ ya: 2026, income: "84000.00", tax_paid: "3000.00", zakat: "250.50", deadline: "2027-06-01", claims: { epf: 4000, lifestyle: 2500.5 } });
    expect(inputFromRow({ ...row, ...written, claims: written.claims })).toEqual(inputFromRow(row));
  });
  it("drops a bad deadline and clamps counts", () => {
    const written = rowFromInput({ ...inputFromRow(row), childrenUnder18: 99, incomeCents: -5 }, { ya: 2026, filingType: "business", deadline: "31/12/2027", remindersOn: false, filed: true });
    expect(written).toMatchObject({ kids: 30, income: "0.00", deadline: null, filing_type: "business", reminders_on: false, filed: true });
  });
});
