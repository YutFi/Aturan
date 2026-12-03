"use client";

import { Check, Pencil, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { CategoryIcon } from "@/components/ui/category-icon";
import { inputClass } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { CATEGORIES, CURRENCIES } from "@/lib/categories";
import { describeDbError } from "@/lib/db-error";
import { centsToDecimalString, formatMoney, toCents } from "@/lib/money";
import {
  FREQUENCY_LABELS, addPeriod, dueText, frequencyWord, shortDate, type BillRow, type BillView, type BillsOverview, type Frequency, type Suggestion,
} from "@/lib/recurring";
import { createClient } from "@/lib/supabase/client";
import { billInputSchema, fieldErrors, type FieldErrors } from "@/lib/validation";

const REMIND_OPTIONS = [
  { value: 0, label: "On the day" },
  { value: 1, label: "1 day before" },
  { value: 3, label: "3 days before" },
  { value: 7, label: "1 week before" },
];

const btn = "press inline-flex h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold disabled:opacity-60";

export function BillsManager({ overview, defaultCurrency, today, startAdding = false }: { overview: BillsOverview; defaultCurrency: string; today: string; startAdding?: boolean }) {
  const router = useRouter();
  const [sheet, setSheet] = useState<{ mode: "add" } | { mode: "edit"; bill: BillRow } | null>(startAdding ? { mode: "add" } : null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function run(id: string, action: () => PromiseLike<{ error: { code?: string; message?: string } | null }>) {
    setBusy(id);
    setMessage(null);
    const { error } = await action();
    setBusy(null);
    if (error) {
      setMessage(`Could not save. ${describeDbError(error)}`.trim());
      return;
    }
    router.refresh();
  }

  const db = () => createClient().from("recurring_bills");
  const confirm = (s: Suggestion, status: "active" | "dismissed") => run(`s:${s.matchKey}`, () => db().insert({
    name: s.name, match_key: s.matchKey, amount: centsToDecimalString(s.amountCents), currency: s.currency,
    category: s.category, frequency: s.frequency, next_due: s.nextDue, status,
  }));
  const markPaid = (v: BillView) => run(v.bill.id, () => db().update({ next_due: addPeriod(v.schedule.due, v.bill.frequency) }).eq("id", v.bill.id));
  const unhide = (b: BillRow) => run(b.id, () => db().delete().eq("id", b.id));

  function done() {
    setSheet(null);
    router.refresh();
  }

  const { bills, suggestions, dismissed, monthlyByCurrency } = overview;

  return (
    <div className="space-y-6">
      {message && <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">{message}</p>}

      {monthlyByCurrency.length > 0 && (
        <section className="card anim-rise p-4 sm:p-5" aria-label="Bills each month">
          <div className="text-xs font-medium uppercase tracking-wide text-muted">Your bills each month</div>
          <div className="money mt-1.5 text-3xl font-semibold">
            {monthlyByCurrency.map((t) => formatMoney(t.cents, t.currency)).join(" + ")}
          </div>
          <p className="mt-1 text-xs text-muted">About this much goes out every month for {bills.length} bill{bills.length === 1 ? "" : "s"}. Weekly and yearly ones are averaged.</p>
        </section>
      )}

      {suggestions.length > 0 && (
        <section aria-labelledby="suggest-title" className="space-y-3">
          <div>
            <h2 id="suggest-title" className="text-base font-semibold">Are these bills?</h2>
            <p className="text-sm text-muted">These payments repeat on a regular schedule. Say yes and Aturan will remind you before the next one.</p>
          </div>
          <ul className="grid gap-3 md:grid-cols-2">
            {suggestions.map((s) => (
              <li key={`${s.matchKey}|${s.currency}`} className="card p-4" data-testid="bill-suggestion">
                <div className="flex items-start gap-3">
                  <CategoryIcon category={s.category} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{s.name}</p>
                    <p className="text-sm text-muted">
                      {formatMoney(s.amountCents, s.currency)} every {frequencyWord(s.frequency)} · paid {s.count} times, last on {shortDate(s.lastPaid)}
                    </p>
                    <p className="text-sm">Next one expected around <b>{shortDate(s.nextDue)}</b></p>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button type="button" disabled={busy !== null} onClick={() => confirm(s, "active")} className={`${btn} bg-accent text-accent-ink hover:bg-accent-strong`}>
                    <Check size={16} aria-hidden="true" /> Yes, it&apos;s a bill
                  </button>
                  <button type="button" disabled={busy !== null} onClick={() => confirm(s, "dismissed")} className={`${btn} border border-border bg-surface-2`}>
                    <X size={16} aria-hidden="true" /> Not a bill
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="bills-list-title" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="bills-list-title" className="text-base font-semibold">Your bills</h2>
          <button type="button" onClick={() => setSheet({ mode: "add" })} className={`${btn} bg-accent text-accent-ink hover:bg-accent-strong`}>
            <Plus size={18} aria-hidden="true" /> Add a bill
          </button>
        </div>
        {bills.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border p-6 text-center">
            <p className="font-medium">No bills yet</p>
            <p className="mt-1 text-sm text-muted">Add things you pay regularly, like your phone plan, internet, rent or Netflix. Aturan will remind you before each one is due.</p>
          </div>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {bills.map((v) => (
              <BillCard key={v.bill.id} view={v} busy={busy !== null} onPaid={() => markPaid(v)} onEdit={() => setSheet({ mode: "edit", bill: v.bill })} />
            ))}
          </ul>
        )}
        {bills.some((v) => v.bill.match_key) && (
          <p className="text-xs text-muted">When a payment for a bill arrives, Aturan moves it to the next date by itself. Use Mark as paid for bills you pay another way, like cash.</p>
        )}
      </section>

      {dismissed.length > 0 && (
        <details className="rounded-xl bg-surface-2 px-4 py-2 text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium">Hidden suggestions ({dismissed.length})</summary>
          <ul className="space-y-2 pb-3">
            {dismissed.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3">
                <span className="truncate text-muted">{b.name}</span>
                <button type="button" disabled={busy !== null} onClick={() => unhide(b)} className="inline-flex min-h-11 items-center px-1 text-accent-strong">Suggest again</button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <Sheet open={sheet !== null} onClose={() => setSheet(null)} title={sheet?.mode === "edit" ? "Edit bill" : "Add a bill"}>
        {sheet && (
          <BillForm key={sheet.mode === "edit" ? sheet.bill.id : "new"} bill={sheet.mode === "edit" ? sheet.bill : undefined} defaultCurrency={defaultCurrency} today={today} onDone={done} />
        )}
      </Sheet>
    </div>
  );
}

function BillCard({ view, busy, onPaid, onEdit }: { view: BillView; busy: boolean; onPaid: () => void; onEdit: () => void }) {
  const { bill, schedule } = view;
  const tone = schedule.overdue ? "bg-danger/15 text-danger" : schedule.dueSoon ? "bg-warning/15 text-warning" : "bg-surface-2 text-muted";
  return (
    <li className={`card p-4 ${schedule.overdue ? "!border-danger/50" : schedule.dueSoon ? "!border-warning/50" : ""}`} data-testid="bill">
      <div className="flex items-start gap-3">
        <CategoryIcon category={bill.category} size={40} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-semibold">{bill.name}</h3>
          <p className="text-sm text-muted">{formatMoney(toCents(bill.amount), bill.currency)} · {FREQUENCY_LABELS[bill.frequency].toLowerCase()}</p>
        </div>
        <button type="button" onClick={onEdit} aria-label={`Edit ${bill.name}`} className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-muted hover:text-text">
          <Pencil size={18} aria-hidden="true" />
        </button>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${tone}`}>{dueText(schedule)}</span>
        <button type="button" disabled={busy} onClick={onPaid} className={`${btn} border border-border bg-surface-2 hover:border-accent/60`}>
          <Check size={16} aria-hidden="true" /> Mark as paid
        </button>
      </div>
      {schedule.lastPaid && <p className="mt-2 text-xs text-muted">Last paid on {shortDate(schedule.lastPaid)}</p>}
    </li>
  );
}

function BillForm({ bill, defaultCurrency, today, onDone }: { bill?: BillRow; defaultCurrency: string; today: string; onDone: () => void }) {
  const uid = useId();
  const [name, setName] = useState(bill?.name ?? "");
  const [amount, setAmount] = useState(bill ? String(bill.amount) : "");
  const [currency, setCurrency] = useState(bill?.currency ?? defaultCurrency);
  const [category, setCategory] = useState(bill?.category ?? "Bills & Utilities");
  const [frequency, setFrequency] = useState<Frequency>(bill?.frequency ?? "monthly");
  const [nextDue, setNextDue] = useState(bill?.next_due ?? today);
  const [remind, setRemind] = useState(String(bill?.remind_days ?? 3));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const parsed = billInputSchema.safeParse({ name, amount: amount.trim(), currency, category, frequency, next_due: nextDue, remind_days: remind });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setMessage(null);
    setBusy(true);
    const table = createClient().from("recurring_bills");
    const { error } = bill ? await table.update(parsed.data).eq("id", bill.id) : await table.insert({ ...parsed.data, status: "active" });
    setBusy(false);
    if (error) {
      setMessage(`Could not save. ${describeDbError(error)}`.trim());
      return;
    }
    onDone();
  }

  async function remove() {
    if (!bill) return;
    setBusy(true);
    const { error } = await createClient().from("recurring_bills").delete().eq("id", bill.id);
    setBusy(false);
    if (error) {
      setMessage(`Could not delete. ${describeDbError(error)}`.trim());
      return;
    }
    onDone();
  }

  const err = (k: string) => errors[k] && <p className="text-sm text-danger">{errors[k]}</p>;

  return (
    <form onSubmit={save} noValidate className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor={`${uid}-name`} className="block text-sm font-medium">Name</label>
        <input id={`${uid}-name`} autoComplete="off" placeholder="e.g. Unifi, Netflix, Rent" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={errors.name ? true : undefined} className={inputClass} />
        {err("name")}
      </div>
      <div className="grid grid-cols-[1fr_7rem] gap-3">
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-amt`} className="block text-sm font-medium">Amount</label>
          <input id={`${uid}-amt`} inputMode="decimal" autoComplete="off" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={errors.amount ? true : undefined} className={inputClass} />
          {err("amount")}
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-cur`} className="block text-sm font-medium">Currency</label>
          <select id={`${uid}-cur`} value={currency} onChange={(e) => setCurrency(e.target.value)} className={inputClass}>
            {CURRENCIES.map((c) => (<option key={c}>{c}</option>))}
          </select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-freq`} className="block text-sm font-medium">How often</label>
          <select id={`${uid}-freq`} value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)} className={inputClass}>
            {(Object.keys(FREQUENCY_LABELS) as Frequency[]).map((f) => (<option key={f} value={f}>{FREQUENCY_LABELS[f]}</option>))}
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-due`} className="block text-sm font-medium">Next due</label>
          <input id={`${uid}-due`} type="date" value={nextDue} onChange={(e) => setNextDue(e.target.value)} aria-invalid={errors.next_due ? true : undefined} className={inputClass} />
          {err("next_due")}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-cat`} className="block text-sm font-medium">Category</label>
          <select id={`${uid}-cat`} value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass}>
            {CATEGORIES.map((c) => (<option key={c}>{c}</option>))}
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-rem`} className="block text-sm font-medium">Remind me</label>
          <select id={`${uid}-rem`} value={remind} onChange={(e) => setRemind(e.target.value)} className={inputClass}>
            {REMIND_OPTIONS.map((o) => (<option key={o.value} value={o.value}>{o.label}</option>))}
          </select>
        </div>
      </div>
      {message && <p role="alert" className="text-sm text-danger">{message}</p>}
      <button type="submit" disabled={busy} className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-accent px-5 font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-60">
        {busy ? "Saving…" : bill ? "Save changes" : "Add bill"}
      </button>
      {bill && (
        <div className="border-t border-border pt-4">
          {confirmDelete ? (
            <div className="space-y-3">
              <p className="text-sm">Remove this bill? Your expenses are not affected.</p>
              <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={() => setConfirmDelete(false)} disabled={busy} className="h-12 rounded-xl border border-border bg-surface-2 font-medium">Keep it</button>
                <button type="button" onClick={remove} disabled={busy} className="h-12 rounded-xl bg-danger font-semibold text-black disabled:opacity-60">Remove</button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="h-12 w-full rounded-xl border border-danger/40 text-danger">Remove bill</button>
          )}
        </div>
      )}
    </form>
  );
}
