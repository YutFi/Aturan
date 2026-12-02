"use client";

import { Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { CURRENCIES } from "@/lib/categories";
import { formatMoney } from "@/lib/money";
import type { BudgetProgress } from "@/lib/stats";
import { createClient } from "@/lib/supabase/client";
import { BUDGET_CATEGORIES, budgetInputSchema, fieldErrors, type FieldErrors } from "@/lib/validation";
import { Sheet } from "@/components/ui/sheet";
import { inputClass } from "@/components/ui/field";
import { describeDbError } from "@/lib/db-error";

export type BudgetItem = { id: string; category: string; currency: string; amount: string; progress: BudgetProgress };

export function BudgetsManager({ items, defaultCurrency }: { items: BudgetItem[]; defaultCurrency: string }) {
  const router = useRouter();
  const [sheet, setSheet] = useState<{ mode: "add" } | { mode: "edit"; item: BudgetItem } | null>(null);

  function done() {
    setSheet(null);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button type="button" onClick={() => setSheet({ mode: "add" })} className="inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-4 font-semibold text-accent-ink hover:bg-accent-strong">
          <Plus size={18} aria-hidden="true" /> New budget
        </button>
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-6 text-center">
          <p className="font-medium">No budgets yet</p>
          <p className="mt-1 text-sm text-muted">Set a monthly limit for everything, or for a single category such as Food &amp; Drink.</p>
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {items.map((b) => (<BudgetCard key={b.id} item={b} onEdit={() => setSheet({ mode: "edit", item: b })} />))}
        </ul>
      )}

      <Sheet open={sheet !== null} onClose={() => setSheet(null)} title={sheet?.mode === "edit" ? "Edit budget" : "New budget"}>
        {sheet && (
          <BudgetForm key={sheet.mode === "edit" ? sheet.item.id : "new"} item={sheet.mode === "edit" ? sheet.item : undefined} defaultCurrency={defaultCurrency} onDone={done} />
        )}
      </Sheet>
    </div>
  );
}

function BudgetCard({ item, onEdit }: { item: BudgetItem; onEdit: () => void }) {
  const p = item.progress;
  const state = p.exceeded ? "exceeded" : p.percent >= 80 ? "near" : "ok";
  const bar = state === "exceeded" ? "var(--danger)" : state === "near" ? "var(--warning)" : "var(--accent)";
  return (
    <li className={`rounded-2xl border bg-surface p-4 ${state === "exceeded" ? "border-danger/50" : "border-border"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate font-semibold">{item.category === "Overall" ? "Overall" : item.category}</h3>
          <p className="text-xs text-muted">Monthly · {item.currency}</p>
        </div>
        <button type="button" onClick={onEdit} aria-label={`Edit ${item.category} budget`} className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-muted hover:text-text">
          <Pencil size={18} aria-hidden="true" />
        </button>
      </div>
      <div className="mt-3 flex items-baseline justify-between gap-2">
        <span className="text-xl font-semibold tabular-nums">{formatMoney(p.spentCents, item.currency)}</span>
        <span className="text-sm tabular-nums text-muted">of {formatMoney(p.budgetCents, item.currency)}</span>
      </div>
      <div
        className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface-2"
        role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, p.percent)}
        aria-label={`${item.category} budget used`}
      >
        <div className="h-full rounded-full" style={{ width: `${Math.min(100, p.percent)}%`, background: bar }} />
      </div>
      <p className={`mt-2 text-sm ${state === "exceeded" ? "text-danger" : state === "near" ? "text-warning" : "text-muted"}`}>
        {state === "exceeded"
          ? `Over budget by ${formatMoney(-p.remainingCents, item.currency)} (${p.percent}%)`
          : `${formatMoney(p.remainingCents, item.currency)} left · ${p.percent}% used`}
      </p>
    </li>
  );
}

function BudgetForm({ item, defaultCurrency, onDone }: { item?: BudgetItem; defaultCurrency: string; onDone: () => void }) {
  const uid = useId();
  const [category, setCategory] = useState(item?.category ?? "Overall");
  const [currency, setCurrency] = useState(item?.currency ?? defaultCurrency);
  const [amount, setAmount] = useState(item?.amount ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const parsed = budgetInputSchema.safeParse({ category, currency, amount: amount.trim() });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setMessage(null);
    setBusy(true);
    const supabase = createClient();
    const values = { category: parsed.data.category, currency: parsed.data.currency, amount: parsed.data.amount, period: "monthly" };
    const { error } = item
      ? await supabase.from("budgets").update(values).eq("id", item.id)
      : await supabase.from("budgets").insert(values);
    setBusy(false);
    if (error) {
      setMessage(error.code === "23505" ? "You already have a budget for that category and currency. Edit it instead." : `Could not save. ${describeDbError(error)}`.trim());
      return;
    }
    onDone();
  }

  async function remove() {
    if (!item) return;
    setBusy(true);
    const { error } = await createClient().from("budgets").delete().eq("id", item.id);
    setBusy(false);
    if (error) {
      setMessage(`Could not delete. ${describeDbError(error)}`.trim());
      return;
    }
    onDone();
  }

  return (
    <form onSubmit={save} noValidate className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor={`${uid}-cat`} className="block text-sm font-medium">Category</label>
        <select id={`${uid}-cat`} value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass}>
          {BUDGET_CATEGORIES.map((c) => (<option key={c}>{c}</option>))}
        </select>
        {errors.category && <p className="text-sm text-danger">{errors.category}</p>}
      </div>
      <div className="grid grid-cols-[1fr_7rem] gap-3">
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-amt`} className="block text-sm font-medium">Monthly limit</label>
          <input id={`${uid}-amt`} inputMode="decimal" autoComplete="off" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={errors.amount ? true : undefined} className={inputClass} />
          {errors.amount && <p className="text-sm text-danger">{errors.amount}</p>}
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-cur`} className="block text-sm font-medium">Currency</label>
          <select id={`${uid}-cur`} value={currency} onChange={(e) => setCurrency(e.target.value)} className={inputClass}>
            {CURRENCIES.map((c) => (<option key={c}>{c}</option>))}
          </select>
        </div>
      </div>
      {message && <p role="alert" className="text-sm text-danger">{message}</p>}
      <button type="submit" disabled={busy} className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-accent px-5 font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-60">
        {busy ? "Saving…" : item ? "Save changes" : "Create budget"}
      </button>
      {item && (
        <div className="border-t border-border pt-4">
          {confirmDelete ? (
            <div className="space-y-3">
              <p className="text-sm">Delete this budget? Your expenses are not affected.</p>
              <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={() => setConfirmDelete(false)} disabled={busy} className="h-12 rounded-xl border border-border bg-surface-2 font-medium">Keep it</button>
                <button type="button" onClick={remove} disabled={busy} className="h-12 rounded-xl bg-danger font-semibold text-black disabled:opacity-60">Delete</button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="h-12 w-full rounded-xl border border-danger/40 text-danger">Delete budget</button>
          )}
        </div>
      )}
    </form>
  );
}
