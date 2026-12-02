"use client";

import { Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { CATEGORIES, CURRENCIES, PAYMENT_METHODS } from "@/lib/categories";
import type { ExpenseRow } from "@/lib/stats";
import { createClient } from "@/lib/supabase/client";
import { confirmedExpenseSchema, fieldErrors, type FieldErrors } from "@/lib/validation";
import { inputClass } from "@/components/ui/field";
import { describeDbError } from "@/lib/db-error";

/** "2026-12-02T13:45" in the phone's own time zone, as <input type="datetime-local"> expects. */
export function toLocalInput(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

type Props = {
  /** The expense being edited; omit to add a new one. */
  expense?: ExpenseRow;
  defaultCurrency: string;
  onDone: () => void;
};

export function ExpenseForm({ expense, defaultCurrency, onDone }: Props) {
  const uid = useId();
  const editing = Boolean(expense);
  const [amount, setAmount] = useState(expense ? String(expense.amount) : "");
  const [currency, setCurrency] = useState(expense?.currency ?? defaultCurrency);
  const [merchant, setMerchant] = useState(expense?.merchant ?? "");
  const [category, setCategory] = useState(expense?.category ?? "Other");
  const [paymentMethod, setPaymentMethod] = useState(expense?.payment_method ?? "");
  const [date, setDate] = useState(toLocalInput(expense?.transaction_date));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const when = new Date(date);
    const parsed = confirmedExpenseSchema.safeParse({
      amount: amount.trim(),
      currency,
      merchant,
      category,
      paymentMethod: paymentMethod || null,
      transactionDate: Number.isNaN(when.getTime()) ? "" : when.toISOString(),
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      setMessage("Please fix the highlighted fields.");
      return;
    }
    setErrors({});
    setMessage(null);
    setBusy(true);
    const d = parsed.data;
    const values = {
      amount: d.amount,
      currency: d.currency,
      merchant: d.merchant,
      category: d.category,
      payment_method: d.paymentMethod,
      transaction_date: d.transactionDate,
    };
    const supabase = createClient();
    const { error } = expense
      ? await supabase.from("expenses").update(values).eq("id", expense.id)
      : await supabase.from("expenses").insert({ ...values, source: "Manual" });
    setBusy(false);
    if (error) {
      setMessage(`Could not save. ${describeDbError(error)}`.trim());
      return;
    }
    onDone();
  }

  async function remove() {
    if (!expense) return;
    setBusy(true);
    const { error } = await createClient().from("expenses").delete().eq("id", expense.id);
    setBusy(false);
    if (error) {
      setMessage(`Could not delete. ${describeDbError(error)}`.trim());
      return;
    }
    onDone();
  }

  return (
    <form onSubmit={save} noValidate className="space-y-4">
      <div className="grid grid-cols-[1fr_7rem] gap-3">
        <Labeled id={`${uid}-amount`} label="Amount" error={errors.amount}>
          <input id={`${uid}-amount`} inputMode="decimal" autoComplete="off" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={errors.amount ? true : undefined} className={inputClass} />
        </Labeled>
        <Labeled id={`${uid}-currency`} label="Currency" error={errors.currency}>
          <select id={`${uid}-currency`} value={currency} onChange={(e) => setCurrency(e.target.value)} className={inputClass}>
            {CURRENCIES.map((c) => (<option key={c}>{c}</option>))}
          </select>
        </Labeled>
      </div>
      <Labeled id={`${uid}-merchant`} label="Merchant" error={errors.merchant}>
        <input id={`${uid}-merchant`} autoComplete="off" maxLength={200} value={merchant} onChange={(e) => setMerchant(e.target.value)} aria-invalid={errors.merchant ? true : undefined} className={inputClass} />
      </Labeled>
      <div className="grid gap-4 sm:grid-cols-2">
        <Labeled id={`${uid}-category`} label="Category" error={errors.category}>
          <select id={`${uid}-category`} value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass}>
            {CATEGORIES.map((c) => (<option key={c}>{c}</option>))}
          </select>
        </Labeled>
        <Labeled id={`${uid}-pm`} label="Payment method" error={errors.paymentMethod}>
          <select id={`${uid}-pm`} value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className={inputClass}>
            <option value="">Not stated</option>
            {PAYMENT_METHODS.map((m) => (<option key={m}>{m}</option>))}
          </select>
        </Labeled>
      </div>
      <Labeled id={`${uid}-date`} label="Date and time" error={errors.transactionDate}>
        <input id={`${uid}-date`} type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} aria-invalid={errors.transactionDate ? true : undefined} className={inputClass} />
      </Labeled>

      {message && <p role="alert" className="text-sm text-danger">{message}</p>}

      <button type="submit" disabled={busy} className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-accent px-5 font-semibold text-accent-ink transition hover:bg-accent-strong disabled:opacity-60">
        {busy ? "Saving…" : editing ? "Save changes" : "Add expense"}
      </button>

      {editing && (
        <div className="border-t border-border pt-4">
          {confirmDelete ? (
            <div className="space-y-3">
              <p className="text-sm">Delete this expense? This can&apos;t be undone.</p>
              <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={() => setConfirmDelete(false)} disabled={busy} className="h-12 rounded-xl border border-border bg-surface-2 font-medium">Keep it</button>
                <button type="button" onClick={remove} disabled={busy} className="h-12 rounded-xl bg-danger font-semibold text-black disabled:opacity-60">Delete</button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-danger/40 text-danger">
              <Trash2 size={18} aria-hidden="true" /> Delete expense
            </button>
          )}
        </div>
      )}
    </form>
  );
}

function Labeled({ id, label, error, children }: { id: string; label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      {children}
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}
