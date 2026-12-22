import Link from "next/link";
import { BellRing, ChevronRight, Landmark } from "lucide-react";
import { estimateTax } from "@/lib/malaysia/income-tax";
import { YA2025, taxYearData } from "@/lib/malaysia/tax-data";
import { effectiveDeadline, isReminderActive, taxReminder, type TaxReminder } from "@/lib/malaysia/tax-deadlines";
import { inputFromRow, type TaxProfileRow } from "@/lib/malaysia/tax-profile";
import { formatMoney } from "@/lib/money";

/** The newest saved year whose reminder is on, not marked filed and not long past. */
export function pickTaxReminder(rows: TaxProfileRow[], today: string): { row: TaxProfileRow; reminder: TaxReminder } | null {
  for (const row of rows) {
    if (!row.reminders_on || row.filed) continue;
    const due = effectiveDeadline(row.ya, row.filing_type, row.deadline);
    if (!due) continue;
    const reminder = taxReminder(row.ya, due, today);
    if (reminder.state !== "quiet") return { row, reminder };
  }
  return null;
}

const base = "card press flex items-center gap-3 p-4 hover:border-accent/60";

/** Dashboard entry for income tax: a plain link until figures are saved, then the filing reminder with the estimate. */
export function TaxCard({ rows, today }: { rows: TaxProfileRow[]; today: string }) {
  const pick = pickTaxReminder(rows, today);
  if (!pick) {
    return (
      <Link href="/payments/tax" className={base}>
        <span aria-hidden="true" className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent-strong"><Landmark size={20} /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Income tax</span>
          <span className="block text-sm text-muted">Estimate what you may owe LHDN and get a reminder before you file.</span>
        </span>
        <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-muted" />
      </Link>
    );
  }

  const { row, reminder } = pick;
  const data = taxYearData(row.ya) ?? YA2025;
  const result = estimateTax(inputFromRow(row), data);
  const hasIncome = result.incomeCents > 0;
  const active = isReminderActive(reminder);
  const estimate = !hasIncome
    ? "Add your income to see an estimate."
    : result.balanceCents > 0
      ? `Your estimate: ${formatMoney(result.taxPayableCents, "MYR")} tax, about ${formatMoney(result.balanceCents, "MYR")} still to pay.`
      : result.balanceCents < 0
        ? `Your estimate: ${formatMoney(result.taxPayableCents, "MYR")} tax, you may get about ${formatMoney(-result.balanceCents, "MYR")} back.`
        : `Your estimate: ${formatMoney(result.taxPayableCents, "MYR")} tax, matching what you paid.`;

  return (
    <Link href="/payments/tax" data-testid="tax-reminder-card" className={`${base} ${active ? "border-warning/40 bg-warning/10" : ""}`}>
      <span aria-hidden="true" className={`inline-flex size-10 shrink-0 items-center justify-center rounded-xl ${active ? "bg-warning/20 text-warning" : "bg-accent/15 text-accent-strong"}`}>
        {active ? <BellRing size={20} /> : <Landmark size={20} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{reminder.title}</span>
        <span className="block text-sm text-muted">{estimate}</span>
        {active && reminder.detail && <span className="mt-0.5 block text-sm text-muted">{reminder.detail}</span>}
      </span>
      <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-muted" />
    </Link>
  );
}
