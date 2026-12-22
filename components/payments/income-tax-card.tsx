import { Landmark } from "lucide-react";
import { PaymentCard } from "@/components/payments/payment-card";
import { estimateTax } from "@/lib/malaysia/income-tax";
import { YA2025, taxYearData } from "@/lib/malaysia/tax-data";
import { effectiveDeadline, isReminderActive, taxReminder } from "@/lib/malaysia/tax-deadlines";
import { inputFromRow, type TaxProfileRow } from "@/lib/malaysia/tax-profile";
import { formatMoney } from "@/lib/money";
import { shortDate } from "@/lib/recurring";

const myr = (cents: number) => formatMoney(cents, "MYR");

/** Newest saved year that has income in it, or nothing. */
export function newestTaxRow(rows: TaxProfileRow[]): TaxProfileRow | undefined {
  return rows.find((r) => taxYearData(r.ya) && Number(r.income) > 0);
}

/** The Income tax card on the Tax & payments page. Plain "not set up" until figures are saved. */
export function IncomeTaxCard({ rows, today }: { rows: TaxProfileRow[]; today: string }) {
  const row = newestTaxRow(rows);
  const href = "/payments/tax";
  const icon = <Landmark size={20} />;
  if (!row) {
    return <PaymentCard testId="payments-income-tax" href={href} icon={icon} title="Income tax" subtitle="LHDN, once a year" big="Not set up" note="Work out what you owe and get a reminder before you file." />;
  }

  const data = taxYearData(row.ya) ?? YA2025;
  const result = estimateTax(inputFromRow(row), data);
  const due = effectiveDeadline(row.ya, row.filing_type, row.deadline);
  const reminder = due ? taxReminder(row.ya, due, today) : null;
  const active = !row.filed && reminder !== null && isReminderActive(reminder);
  const percent = result.taxPayableCents > 0 ? Math.round((result.taxPaidCents / result.taxPayableCents) * 100) : 0;

  const money = result.balanceCents > 0
    ? `About ${myr(result.balanceCents)} still to pay`
    : result.balanceCents < 0
      ? `You may get about ${myr(-result.balanceCents)} back`
      : "Matches what you paid";
  const when = row.filed ? "Marked as filed." : due ? `${reminder && reminder.daysUntil < 0 ? "Was due" : "Due"} ${shortDate(due, true)}.` : "";

  return (
    <PaymentCard
      testId="payments-income-tax" href={href} icon={icon} title="Income tax" subtitle={`${data.label} estimate`}
      big={myr(result.taxPayableCents)} bigNote={`${myr(result.taxPaidCents)} paid`} percent={percent}
      tone={active ? "warn" : "ok"} note={`${money}. ${when}`.trim()}
    />
  );
}
