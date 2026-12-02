"use client";

import { useId, useState } from "react";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { CATEGORIES, CURRENCIES, ENTRY_TYPE_LABELS, PAYMENT_METHODS, type EntryType } from "@/lib/categories";
import type { ParseResult } from "@/lib/parser";
import { createClient } from "@/lib/supabase/client";
import { confirmedExpenseSchema, fieldErrors, type FieldErrors } from "@/lib/validation";
import { FIXTURES } from "@/tests/fixtures/messages";

const SOURCES = [
  "Maybank Notification", "CIMB Notification", "Public Bank Notification", "RHB Notification",
  "Hong Leong Notification", "GrabPay", "Touch 'n Go eWallet", "DBS Notification", "OCBC Notification",
  "UOB Notification", "Apple Pay", "DuitNow", "PayNow", "Other",
];

type Draft = {
  amount: string;
  currency: string;
  merchant: string;
  category: string;
  paymentMethod: string;
  entryType: EntryType;
  fromAccount: string;
  toAccount: string;
  date: string; // datetime-local value
};

const inputClass =
  "block h-12 w-full rounded-xl border border-border bg-surface-2 px-4 text-text focus:border-accent focus:outline-none aria-[invalid]:border-danger";

function toLocalInput(iso: string | null): string {
  const d = iso ? new Date(iso) : new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function draftFrom(result: ParseResult): Draft {
  return {
    amount: result.amount ?? "",
    currency: result.currency ?? "",
    merchant: result.merchantFound ? result.merchant : "",
    category: result.category,
    paymentMethod: result.paymentMethod ?? "",
    entryType: result.entryType,
    fromAccount: result.fromAccount ?? "",
    toAccount: result.toAccount ?? "",
    date: toLocalInput(result.transactionDate),
  };
}

const confidenceStyle = {
  high: "border-accent/40 bg-accent/10 text-accent-strong",
  medium: "border-warning/40 bg-warning/10 text-warning",
  low: "border-danger/40 bg-danger/10 text-danger",
} as const;

const kindLabel: Record<ParseResult["kind"], string> = {
  transaction: "Looks like a purchase",
  income: "Money received",
  topup: "Wallet top-up (not spending)",
  promotional: "Promotional message",
  not_expense: "Not an expense",
  unrecognised: "Not recognised",
};

export function ParserTester() {
  const uid = useId();
  const [fixtureId, setFixtureId] = useState("");
  const [source, setSource] = useState(SOURCES[0]);
  const [text, setText] = useState("");
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [result, setResult] = useState<ParseResult | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  function pickFixture(id: string) {
    setFixtureId(id);
    const f = FIXTURES.find((x) => x.id === id);
    if (f) {
      setText(f.text);
      setSource(SOURCES.includes(f.source) ? f.source : "Other");
    }
    setResult(null);
    setDraft(null);
  }

  async function parse() {
    setParsing(true);
    setParseError(null);
    setSaveMessage(null);
    setConfirmed(false);
    setErrors({});
    try {
      const res = await fetch("/api/parser-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ raw_text: text, source }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.result) {
        setResult(null);
        setDraft(null);
        setParseError(
          res.status === 401 ? "Your session has expired. Please sign in again."
            : json?.message ?? "Could not parse that message. Try again.",
        );
        return;
      }
      setResult(json.result as ParseResult);
      setDraft(draftFrom(json.result as ParseResult));
    } catch {
      setParseError("You appear to be offline. Check your connection and try again.");
    } finally {
      setParsing(false);
    }
  }

  async function save() {
    if (!draft) return;
    const date = new Date(draft.date);
    const parsed = confirmedExpenseSchema.safeParse({
      amount: draft.amount,
      currency: draft.currency,
      merchant: draft.merchant,
      category: draft.category,
      paymentMethod: draft.paymentMethod || null,
      entryType: draft.entryType,
      fromAccount: draft.fromAccount || null,
      toAccount: draft.toAccount || null,
      transactionDate: Number.isNaN(date.getTime()) ? "" : date.toISOString(),
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      setSaveMessage({ tone: "error", text: "Please fix the highlighted fields." });
      return;
    }
    setErrors({});
    setSaving(true);
    setSaveMessage(null);
    const d = parsed.data;
    const { error } = await createClient().from("expenses").insert({
      amount: d.amount,
      currency: d.currency,
      merchant: d.merchant,
      category: d.category,
      payment_method: d.paymentMethod,
      entry_type: d.entryType,
      from_account: d.fromAccount,
      to_account: d.toAccount,
      source: "Parser test",
      transaction_date: d.transactionDate,
      // The pasted text is deliberately not stored for parser tests.
    });
    setSaving(false);
    if (error) {
      setSaveMessage({ tone: "error", text: "Could not save. Please try again." });
      return;
    }
    setSaveMessage({ tone: "ok", text: "Saved as a test expense (source: Parser test)." });
    setConfirmed(false);
  }

  const set = (key: keyof Draft) => (e: { target: { value: string } }) => {
    setDraft((prev) => (prev ? { ...prev, [key]: e.target.value } : prev));
    setConfirmed(false);
    setSaveMessage(null);
  };

  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5" aria-label="Message to test">
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-fixture`} className="block text-sm font-medium">Synthetic example</label>
          <select id={`${uid}-fixture`} className={inputClass} value={fixtureId} onChange={(e) => pickFixture(e.target.value)}>
            <option value="">Choose an example…</option>
            {FIXTURES.map((f) => (<option key={f.id} value={f.id}>{f.label}</option>))}
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-source`} className="block text-sm font-medium">Notification source</label>
          <select id={`${uid}-source`} className={inputClass} value={source} onChange={(e) => setSource(e.target.value)}>
            {SOURCES.map((s) => (<option key={s}>{s}</option>))}
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-text`} className="block text-sm font-medium">Message text</label>
          <textarea
            id={`${uid}-text`} rows={5} maxLength={2000} value={text}
            onChange={(e) => { setText(e.target.value); setFixtureId(""); }}
            placeholder="RM25.90 spent at McDonald's using card ending 1234"
            className="block w-full rounded-xl border border-border bg-surface-2 p-4 text-text placeholder:text-muted/70 focus:border-accent focus:outline-none"
          />
        </div>
        <button
          type="button" onClick={parse} disabled={parsing || text.trim().length === 0}
          className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-accent px-5 font-semibold text-accent-ink transition hover:bg-accent-strong disabled:opacity-60"
        >
          {parsing ? "Reading…" : "Preview parse"}
        </button>
        {parseError && <p role="alert" className="text-sm text-danger">{parseError}</p>}
      </section>

      {result && draft && (
        <section className="space-y-5 rounded-2xl border border-border bg-surface p-4 sm:p-5" aria-label="Parse preview">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-border bg-surface-2 px-3 py-1 text-sm">{kindLabel[result.kind]}</span>
            <span className={`rounded-full border px-3 py-1 text-sm capitalize ${confidenceStyle[result.confidence]}`}>
              {result.confidence} confidence
            </span>
            <span className="rounded-full border border-border px-3 py-1 text-sm text-muted">
              {result.canAutoSave ? "Would be saved automatically" : "Would NOT be saved automatically"}
            </span>
          </div>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
            <Detected label="Amount" value={result.amount} />
            <Detected label="Currency" value={result.currency} />
            <Detected label="Merchant" value={result.merchantFound ? result.merchant : null} />
            <Detected label="Payment method" value={result.paymentMethod} />
            <Detected label="Type" value={ENTRY_TYPE_LABELS[result.entryType]} />
            <Detected label="From" value={result.fromAccount} />
            <Detected label="To" value={result.toAccount} />
            <Detected label="Category" value={result.category} />
            <Detected label="Date in message" value={result.transactionDate ? new Date(result.transactionDate).toLocaleString() : null} />
          </dl>

          {result.warnings.length > 0 && (
            <ul className="space-y-2" aria-label="Warnings">
              {result.warnings.map((w) => (
                <li key={w} className="flex gap-2 text-sm text-warning">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{w}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="space-y-4 border-t border-border pt-5">
            <h2 className="text-base font-semibold">Check and correct</h2>
            <p className="flex gap-2 text-sm text-muted">
              <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>Fix anything that looks wrong, then confirm to save it as a test expense.</span>
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Labeled id={`${uid}-amount`} label="Amount" error={errors.amount}>
                <input id={`${uid}-amount`} inputMode="decimal" value={draft.amount} onChange={set("amount")} aria-invalid={errors.amount ? true : undefined} className={inputClass} />
              </Labeled>
              <Labeled id={`${uid}-currency`} label="Currency" error={errors.currency}>
                <select id={`${uid}-currency`} value={draft.currency} onChange={set("currency")} aria-invalid={errors.currency ? true : undefined} className={inputClass}>
                  <option value="">Choose…</option>
                  {CURRENCIES.map((c) => (<option key={c}>{c}</option>))}
                </select>
              </Labeled>
              <Labeled id={`${uid}-merchant`} label="Merchant" error={errors.merchant}>
                <input id={`${uid}-merchant`} value={draft.merchant} onChange={set("merchant")} placeholder="Unknown Merchant" aria-invalid={errors.merchant ? true : undefined} className={inputClass} />
              </Labeled>
              <Labeled id={`${uid}-category`} label="Category" error={errors.category}>
                <select id={`${uid}-category`} value={draft.category} onChange={set("category")} className={inputClass}>
                  {CATEGORIES.map((c) => (<option key={c}>{c}</option>))}
                </select>
              </Labeled>
              <Labeled id={`${uid}-pm`} label="Payment method" error={errors.paymentMethod}>
                <select id={`${uid}-pm`} value={draft.paymentMethod} onChange={set("paymentMethod")} className={inputClass}>
                  <option value="">Not stated</option>
                  {PAYMENT_METHODS.map((m) => (<option key={m}>{m}</option>))}
                </select>
              </Labeled>
              <Labeled id={`${uid}-date`} label="Date and time" error={errors.transactionDate}>
                <input id={`${uid}-date`} type="datetime-local" value={draft.date} onChange={set("date")} aria-invalid={errors.transactionDate ? true : undefined} className={inputClass} />
              </Labeled>
            </div>

            <label className="flex min-h-11 items-start gap-3 text-sm">
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5 size-5 accent-[var(--accent)]" />
              <span>I&apos;ve checked these details and want to save this test expense.</span>
            </label>

            <button
              type="button" onClick={save} disabled={!confirmed || saving}
              className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-accent px-5 font-semibold text-accent-ink transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? "Saving…" : "Confirm and save"}
            </button>
            {saveMessage && (
              <p role={saveMessage.tone === "error" ? "alert" : "status"} className={`flex items-center gap-2 text-sm ${saveMessage.tone === "ok" ? "text-accent-strong" : "text-danger"}`}>
                {saveMessage.tone === "ok" && <CheckCircle2 size={16} aria-hidden="true" />}
                {saveMessage.text}
              </p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

function Detected({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={value ? "mt-0.5 font-medium" : "mt-0.5 text-muted"}>{value ?? "Not found"}</dd>
    </div>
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
