import type { YearMonth } from "@/lib/dates";
import { buildReportPdf } from "@/lib/backup/pdf";
import {
  buildBackupJson, buildCsv, buildMonthReport,
  type ArchiveExpense, type MonthReport, type PreviousTotals,
} from "@/lib/backup/report";
import type { BudgetRow } from "@/lib/stats";

export type ReportBundle = { report: MonthReport; jsonBytes: Uint8Array; csvBytes: Uint8Array };

/** Everything for one month except the PDF: the report model and the CSV/JSON bytes. */
export function buildReportBundle(o: {
  ym: YearMonth;
  timezone: string;
  expenses: ArchiveExpense[];
  budgets: BudgetRow[];
  previous: PreviousTotals;
  generatedAt: string;
  preferredCurrency: string;
}): ReportBundle {
  const enc = new TextEncoder();
  const json = buildBackupJson({
    ym: o.ym,
    timezone: o.timezone,
    expenses: o.expenses,
    budgets: o.budgets.map((b) => ({ category: b.category, amount: b.amount, currency: b.currency, period: b.period })),
    generatedAt: o.generatedAt,
  });
  return {
    report: buildMonthReport(o),
    jsonBytes: enc.encode(JSON.stringify(json, null, 2)),
    csvBytes: enc.encode(buildCsv(o.expenses, o.timezone)),
  };
}

export const buildPdf = buildReportPdf;
