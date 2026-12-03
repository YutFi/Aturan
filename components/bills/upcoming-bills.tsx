import Link from "next/link";
import { BellRing, CalendarClock } from "lucide-react";
import { CategoryIcon } from "@/components/ui/category-icon";
import { formatMoney, toCents } from "@/lib/money";
import { dueText, reminderText, type BillsOverview } from "@/lib/recurring";

const btn = "press inline-flex h-11 items-center justify-center rounded-xl px-4 text-sm font-semibold";

/** A friendly "due soon" reminder, then the next few bills. Lives on the dashboard. */
export function UpcomingBills({ overview }: { overview: BillsOverview }) {
  const { bills, dueSoon, suggestions } = overview;
  const next = bills.slice(0, 3);

  return (
    <section className="card p-4 sm:p-5" aria-labelledby="bills-title">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="bills-title" className="text-base font-semibold">Upcoming bills</h2>
        {bills.length > 0 && <Link href="/bills" className="inline-flex min-h-11 items-center px-1 text-sm text-accent-strong">All bills</Link>}
      </div>

      {dueSoon.length > 0 && (
        <div role="status" className="mb-3 flex gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          <BellRing size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-warning" />
          <div className="min-w-0 space-y-1">
            <p className="font-semibold">{dueSoon.length === 1 ? "A bill is due soon" : `${dueSoon.length} bills are due soon`}</p>
            {dueSoon.slice(0, 3).map((v) => (<p key={v.bill.id} className="text-muted">{reminderText(v.bill, v.schedule)}</p>))}
          </div>
        </div>
      )}

      {next.length > 0 ? (
        <ul className="divide-y divide-border">
          {next.map(({ bill, schedule }) => (
            <li key={bill.id} className="flex items-center gap-3 py-2.5">
              <CategoryIcon category={bill.category} size={36} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{bill.name}</p>
                <p className={`text-xs ${schedule.overdue ? "text-danger" : schedule.dueSoon ? "text-warning" : "text-muted"}`}>{dueText(schedule)}</p>
              </div>
              <span className="money shrink-0 font-semibold">{formatMoney(toCents(bill.amount), bill.currency)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex gap-3">
          <span aria-hidden="true" className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent-strong">
            <CalendarClock size={20} />
          </span>
          <p className="text-sm text-muted">
            {suggestions.length > 0
              ? `We spotted ${suggestions.length} payment${suggestions.length === 1 ? "" : "s"} that repeat${suggestions.length === 1 ? "s" : ""}, like ${suggestions[0].name}. Are they bills?`
              : "Add bills like your phone, internet or Netflix, and Aturan will remind you before they're due."}
          </p>
        </div>
      )}

      {(next.length === 0 || (suggestions.length > 0 && bills.length > 0)) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {suggestions.length > 0 ? (
            <Link href="/bills" className={`${btn} bg-accent text-accent-ink hover:bg-accent-strong`}>
              {bills.length > 0 ? `Check ${suggestions.length} new suggestion${suggestions.length === 1 ? "" : "s"}` : "Check them"}
            </Link>
          ) : (
            <Link href="/bills?add=1" className={`${btn} bg-accent text-accent-ink hover:bg-accent-strong`}>Add a bill</Link>
          )}
        </div>
      )}
    </section>
  );
}
