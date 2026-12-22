"use client";

import { Trash2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { isLearnable, learnFromCorrection, suggestCategory, type CategoryRule } from "@/lib/categoriser";
import { CATEGORIES, CURRENCIES, ENTRY_TYPES, ENTRY_TYPE_LABELS, PAYMENT_METHODS, type EntryType } from "@/lib/categories";
import type { ExpenseRow } from "@/lib/stats";
import { createClient } from "@/lib/supabase/client";
import { confirmedExpenseSchema, fieldErrors, type FieldErrors } from "@/lib/validation";
import { inputClass } from "@/components/ui/field";
import { describeDbError } from "@/lib/db-error";
import { isSupportedCurrency } from "@/lib/receipt";
import { ReceiptCheck, ReceiptScanner, type ScanOutcome } from "./receipt-scanner";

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
  /** What Aturan has learned from earlier category changes. */
  rules?: CategoryRule[];
  onDone: () => void;
};

export function ExpenseForm({ expense, defaultCurrency, rules = [], onDone }: Props) {
  const uid = useId();
  const editing = Boolean(expense);
  const [amount, setAmount] = useState(expense ? String(expense.amount) : "");
  const [currency, setCurrency] = useState(expense?.currency ?? defaultCurrency);
  const [merchant, setMerchant] = useState(expense?.merchant ?? "");
  const [category, setCategory] = useState(expense?.category ?? "Other");
  // Once the person picks a category themselves, Aturan stops suggesting one and learns from the pick.
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState(expense?.payment_method ?? "");
  const [entryType, setEntryType] = useState<EntryType>(expense?.entry_type ?? "expense");
  // The one account the person fills in: where the money came from (spent, top-up) or went to (received).
  const [account, setAccount] = useState((expense?.entry_type === "income" ? expense.to_account : expense?.from_account) ?? "");
  const [date, setDate] = useState(toLocalInput(expense?.transaction_date));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // A receipt scan: what was read, plus whether the person has confirmed the amount (saving waits for that).
  const [scan, setScan] = useState<ScanOutcome | null>(null);
  const [amountConfirmed, setAmountConfirmed] = useState(true);
  const mustConfirm = scan !== null && scan.parse.total !== null && !amountConfirmed;

  // Free the photo from memory when the form goes away.
  useEffect(() => () => { if (scan) URL.revokeObjectURL(scan.photoUrl); }, [scan]);

  function applyScan(outcome: ScanOutcome) {
    const { parse } = outcome;
    setScan(outcome);
    setErrors({});
    setMessage(null);
    if (parse.total) setAmount(parse.total);
    if (isSupportedCurrency(parse.currency)) setCurrency(parse.currency);
    if (parse.merchant) setMerchant(parse.merchant);
    // What Aturan learned about this shop wins over the guess from the receipt text.
    setCategory((parse.merchant ? suggestCategory(rules, parse.merchant)?.category : null) ?? parse.category);
    if (parse.date) setDate(toLocalInput(parse.date));
    // The amount is only ever a suggestion until the person says it is right.
    setAmountConfirmed(parse.total === null);
  }

  /** The category Aturan learned for what is typed in the merchant box (null when nothing was learned). */
  const learned = entryType === "expense" ? suggestCategory(rules, merchant) : null;

  function changeMerchant(value: string) {
    setMerchant(value);
    // On a new entry the suggestion fills the category until the person chooses one.
    if (!expense && !categoryTouched) setCategory(suggestCategory(rules, value)?.category ?? "Other");
  }

  /** Remembers a changed category so the next payment from this shop gets it. Never blocks saving. */
  async function learn(merchantName: string, chosen: string) {
    if (!isLearnable(merchantName)) return;
    const changed = expense ? chosen !== expense.category : categoryTouched;
    if (!changed) return;
    try {
      const changes = learnFromCorrection(rules, merchantName, chosen as (typeof CATEGORIES)[number]);
      if (changes.upserts.length === 0) return;
      await createClient().from("category_rules").upsert(changes.upserts.map((r) => ({ kind: r.kind, key: r.key, category: r.category, hits: r.hits })), { onConflict: "user_id,kind,key" });
    } catch {
      // Learning is a bonus. A failure here must never lose the saved transaction.
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (mustConfirm) {
      setMessage("Please confirm the amount from the receipt first.");
      return;
    }
    const when = new Date(date);
    const parsed = confirmedExpenseSchema.safeParse({
      amount: amount.trim(),
      currency,
      merchant,
      category: entryType === "expense" ? category : "Other",
      paymentMethod: entryType === "expense" ? paymentMethod || null : null,
      entryType,
      fromAccount: entryType === "income" ? merchant.trim() || null : account.trim() || null,
      toAccount: entryType === "expense" ? merchant.trim() || null : entryType === "topup" ? merchant.trim() || null : account.trim() || null,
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
      entry_type: d.entryType,
      from_account: d.fromAccount,
      to_account: d.toAccount,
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
    if (d.entryType === "expense") await learn(d.merchant, d.category);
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
      {!editing && entryType === "expense" && (
        <div className="space-y-3">
          <ReceiptScanner onScanned={applyScan} />
          {scan && (
            <ReceiptCheck
              photoUrl={scan.photoUrl}
              parse={scan.parse}
              currency={currency}
              amount={amount}
              confirmed={amountConfirmed}
              onPick={(v) => { setAmount(v); setAmountConfirmed(false); }}
              onConfirm={() => setAmountConfirmed(true)}
            />
          )}
        </div>
      )}
      <div role="radiogroup" aria-label="Type" className="grid grid-cols-3 rounded-xl bg-surface-2 p-1">
        {ENTRY_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={entryType === t}
            onClick={() => setEntryType(t)}
            className={`press h-10 rounded-lg text-sm font-medium ${entryType === t ? "bg-bg text-text shadow" : "text-muted"}`}
          >
            {ENTRY_TYPE_LABELS[t]}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-[1fr_7rem] gap-3">
        <Labeled id={`${uid}-amount`} label="Amount" error={errors.amount}>
          <input id={`${uid}-amount`} inputMode="decimal" autoComplete="off" placeholder="0.00" value={amount} onChange={(e) => { setAmount(e.target.value); setAmountConfirmed(true); }} aria-invalid={errors.amount ? true : undefined} className={inputClass} />
        </Labeled>
        <Labeled id={`${uid}-currency`} label="Currency" error={errors.currency}>
          <select id={`${uid}-currency`} value={currency} onChange={(e) => setCurrency(e.target.value)} className={inputClass}>
            {CURRENCIES.map((c) => (<option key={c}>{c}</option>))}
          </select>
        </Labeled>
      </div>
      {currency !== "MYR" && (
        <p data-testid="fx-hint" className="-mt-2 text-xs text-muted">Saved in ringgit. Aturan converts {currency} to MYR at the latest exchange rate and keeps the original amount.</p>
      )}
      <Labeled id={`${uid}-merchant`} label={entryType === "income" ? "Received from" : entryType === "topup" ? "Top-up to (wallet)" : "Merchant"} error={errors.merchant}>
        <input id={`${uid}-merchant`} autoComplete="off" maxLength={200} value={merchant} onChange={(e) => changeMerchant(e.target.value)} aria-invalid={errors.merchant ? true : undefined} className={inputClass} />
      </Labeled>
      <Labeled id={`${uid}-account`} label={entryType === "income" ? "Into account (optional)" : entryType === "topup" ? "From account (optional)" : "Paid from (optional)"} error={errors.fromAccount ?? errors.toAccount}>
        <input id={`${uid}-account`} autoComplete="off" maxLength={100} value={account} onChange={(e) => setAccount(e.target.value)} placeholder="e.g. Maybank" className={inputClass} />
      </Labeled>
      {entryType === "expense" && (
      <div className="grid gap-4 sm:grid-cols-2">
        <Labeled id={`${uid}-category`} label="Category" error={errors.category}>
          <select id={`${uid}-category`} value={category} onChange={(e) => { setCategory(e.target.value); setCategoryTouched(true); }} className={inputClass}>
            {CATEGORIES.map((c) => (<option key={c}>{c}</option>))}
          </select>
          {learned && learned.category === category && <p className="text-xs text-muted">Chosen from your earlier changes. Pick another and Aturan will learn it.</p>}
        </Labeled>
        <Labeled id={`${uid}-pm`} label="Payment method" error={errors.paymentMethod}>
          <select id={`${uid}-pm`} value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className={inputClass}>
            <option value="">Not stated</option>
            {PAYMENT_METHODS.map((m) => (<option key={m}>{m}</option>))}
          </select>
        </Labeled>
      </div>
      )}
      <Labeled id={`${uid}-date`} label="Date and time" error={errors.transactionDate}>
        <input id={`${uid}-date`} type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} aria-invalid={errors.transactionDate ? true : undefined} className={inputClass} />
      </Labeled>

      {message && <p role="alert" className="text-sm text-danger">{message}</p>}

      <button type="submit" disabled={busy || mustConfirm} className="press inline-flex h-12 w-full items-center justify-center rounded-xl bg-accent px-5 font-semibold text-accent-ink shadow-sm hover:bg-accent-strong disabled:opacity-60">
        {busy ? "Saving…" : mustConfirm ? "Confirm the amount first" : editing ? "Save changes" : entryType === "income" ? "Add money received" : entryType === "topup" ? "Add top-up" : "Add expense"}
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
