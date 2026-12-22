"use client";

import { ChevronDown, Lightbulb } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { HISTORY_MONTHS, type BudgetSuggestion } from "@/lib/budget-helper";
import { describeDbError } from "@/lib/db-error";
import { centsToDecimalString, formatMoney } from "@/lib/money";
import { createClient } from "@/lib/supabase/client";

const CURRENCY = "MYR";

function basis(months: number) {
  return months === 1 ? "your last month" : `your last ${months} months`;
}

function note(s: BudgetSuggestion, months: number): string {
  const typical = formatMoney(s.typicalCents, CURRENCY);
  if (s.kind === "tight") return `Your limit of ${formatMoney(s.existingCents as number, CURRENCY)} is below a typical month (${typical}).`;
  if (s.kind === "roomy") return `Your limit of ${formatMoney(s.existingCents as number, CURRENCY)} is well above a typical month (${typical}).`;
  if (s.kind === "fits") return `Your limit of ${formatMoney(s.existingCents as number, CURRENCY)} fits a typical month (${typical}).`;
  const lo = Math.min(...s.monthlyCents), hi = Math.max(...s.monthlyCents);
  return months > 1 && lo !== hi
    ? `A typical month is ${typical} (from ${formatMoney(lo, CURRENCY)} to ${formatMoney(hi, CURRENCY)}).`
    : `A typical month is ${typical}.`;
}

/** Suggested monthly budgets worked out from the person's own recent spending. */
export function BudgetSuggestions({ months, suggestions }: { months: number; suggestions: BudgetSuggestion[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const panelId = useId();

  if (months === 0) {
    return (
      <section aria-label="Suggested budgets" className="rounded-2xl border border-dashed border-border p-5 text-sm text-muted">
        <p className="font-medium text-text">Budget suggestions</p>
        <p className="mt-1">Once you have a full month of spending, Aturan will suggest a budget for each category here.</p>
      </section>
    );
  }
  const actionable = suggestions.filter((s) => s.kind !== "fits");
  const fresh = suggestions.filter((s) => s.kind === "new");

  async function apply(list: BudgetSuggestion[], id: string) {
    setBusy(id);
    setMessage(null);
    const db = createClient();
    let error: { code?: string; message?: string } | null = null;
    const inserts = list.filter((s) => s.existingCents === null).map((s) => ({
      category: s.category, currency: CURRENCY, amount: centsToDecimalString(s.suggestedCents), period: "monthly",
    }));
    if (inserts.length > 0) error = (await db.from("budgets").insert(inserts)).error;
    for (const s of list.filter((x) => x.existingCents !== null)) {
      if (error) break;
      error = (await db.from("budgets").update({ amount: centsToDecimalString(s.suggestedCents) }).eq("id", s.existingId as string)).error;
    }
    setBusy(null);
    if (error) {
      setMessage(error.code === "23505" ? "You already have a budget for that category. Refresh and try again." : `Could not save. ${describeDbError(error)}`.trim());
      return;
    }
    router.refresh();
  }

  const ideas = actionable.length;
  return (
    <section aria-label="Suggested budgets" className="space-y-3">
      <button
        type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((v) => !v)}
        className="card flex w-full items-center gap-3 p-4 text-left"
      >
        <Lightbulb size={20} aria-hidden="true" className="shrink-0 text-accent-strong" />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Suggested budgets</span>
          <span className="block text-sm text-muted">
            {ideas === 0 ? "Your budgets match how you spend" : `${ideas} idea${ideas === 1 ? "" : "s"} from ${basis(months)} of spending`}
          </span>
        </span>
        <ChevronDown size={20} aria-hidden="true" className={`shrink-0 text-muted ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div id={panelId} className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="min-w-0 flex-1 text-sm text-muted">
              Based on {basis(months)} of your own spending{months < HISTORY_MONTHS ? ", so treat these as a rough start" : ""}. Nothing changes until you tap a button.
            </p>
            {fresh.length > 1 && (
              <button type="button" disabled={busy !== null} onClick={() => apply(fresh, "all")} className="inline-flex h-11 items-center rounded-xl border border-border bg-surface-2 px-4 text-sm font-semibold disabled:opacity-60">
                {busy === "all" ? "Saving…" : `Add all ${fresh.length} new`}
              </button>
            )}
          </div>

          {suggestions.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border p-5 text-sm text-muted">No category has a typical month of at least RM20 yet, so there is nothing to suggest.</p>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2" data-testid="budget-suggestions">
              {suggestions.map((s) => (
                <li key={s.category} data-kind={s.kind} className="card flex flex-col gap-2 p-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="truncate font-semibold">{s.category}</h3>
                    <span className="text-lg font-semibold tabular-nums">{formatMoney(s.suggestedCents, CURRENCY)}</span>
                  </div>
                  <p className="text-sm text-muted">{note(s, months)}</p>
                  {s.kind !== "fits" && (
                    <button
                      type="button" disabled={busy !== null} onClick={() => apply([s], s.category)}
                      className="mt-auto inline-flex h-11 items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-60"
                    >
                      {busy === s.category ? "Saving…" : s.kind === "new" ? `Set ${formatMoney(s.suggestedCents, CURRENCY)} a month` : s.kind === "tight" ? `Raise to ${formatMoney(s.suggestedCents, CURRENCY)}` : `Change to ${formatMoney(s.suggestedCents, CURRENCY)}`}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {actionable.length === 0 && suggestions.length > 0 && <p className="text-sm text-good">Your budgets already match how you spend. Nice!</p>}
        </div>
      )}
      {message && <p role="alert" className="text-sm text-danger">{message}</p>}
    </section>
  );
}
