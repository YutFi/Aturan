"use client";

import { Download } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ENTRY_TYPE_LABELS, type EntryType } from "@/lib/categories";
import { toCsv } from "@/lib/csv";
import { createClient } from "@/lib/supabase/client";

const TEST_SOURCES = ["Parser test", "Setup test"];
const COLUMNS = "transaction_date, entry_type, amount, currency, merchant, from_account, to_account, category, payment_method, source, original_amount, original_currency, fx_rate, fx_rate_date, fx_source";

export function DataTools() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmAll, setConfirmAll] = useState("");

  async function exportCsv() {
    setBusy("export");
    setMessage(null);
    const supabase = createClient();
    const rows: unknown[][] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from("expenses").select(COLUMNS).order("transaction_date", { ascending: false }).order("id").range(from, from + 999);
      if (error) { setBusy(null); setMessage({ ok: false, text: "Could not export. Please try again." }); return; }
      for (const r of data) rows.push([r.transaction_date, ENTRY_TYPE_LABELS[(r.entry_type as EntryType) ?? "expense"], r.amount, r.currency, r.merchant, r.from_account, r.to_account, r.category, r.payment_method, r.source, r.original_amount, r.original_currency, r.fx_rate, r.fx_rate_date, r.fx_source]);
      if (data.length < 1000) break;
    }
    const csv = toCsv(["transaction_date", "type", "amount", "currency", "merchant", "from", "to", "category", "payment_method", "source", "original_amount", "original_currency", "fx_rate", "fx_rate_date", "fx_source"], rows);
    const url = URL.createObjectURL(new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `aturan-expenses-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setBusy(null);
    setMessage({ ok: true, text: `Exported ${rows.length} expense${rows.length === 1 ? "" : "s"}.` });
  }

  async function deleteTests() {
    setBusy("tests");
    setMessage(null);
    const { error, count } = await createClient().from("expenses").delete({ count: "exact" }).in("source", TEST_SOURCES);
    setBusy(null);
    if (error) { setMessage({ ok: false, text: "Could not delete. Please try again." }); return; }
    setMessage({ ok: true, text: `Deleted ${count ?? 0} test expense${count === 1 ? "" : "s"}.` });
    router.refresh();
  }

  async function deleteAll() {
    setBusy("all");
    setMessage(null);
    // RLS limits this to your own rows; the filter is only there because a delete needs one.
    const { error, count } = await createClient().from("expenses").delete({ count: "exact" }).gte("amount", 0);
    setBusy(null);
    if (error) { setMessage({ ok: false, text: "Could not delete. Please try again." }); return; }
    setConfirmAll("");
    setMessage({ ok: true, text: `Deleted ${count ?? 0} expense${count === 1 ? "" : "s"}.` });
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <p className="text-sm text-muted">Download every expense as a spreadsheet file. Merchant names starting with = + - or @ are made safe for Excel and Numbers.</p>
        <button type="button" onClick={exportCsv} disabled={busy !== null} className="press inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface-2 font-medium disabled:opacity-60">
          <Download size={18} aria-hidden="true" /> {busy === "export" ? "Preparing…" : "Export expenses (CSV)"}
        </button>
      </div>

      <div className="space-y-2 border-t border-border pt-5">
        <p className="text-sm text-muted">Remove the expenses created by the parser test and setup test. Real expenses are not touched.</p>
        <button type="button" onClick={deleteTests} disabled={busy !== null} className="press h-12 w-full rounded-xl border border-border bg-surface-2 font-medium disabled:opacity-60">
          {busy === "tests" ? "Deleting…" : "Delete test expenses"}
        </button>
      </div>

      <div className="space-y-2 border-t border-border pt-5">
        <p className="text-sm text-muted">Delete <strong className="text-text">all</strong> of your expenses. Budgets and your account stay. Export first if you want a copy; this can&apos;t be undone.</p>
        <label htmlFor="confirm-all" className="block text-sm font-medium">Type DELETE to confirm</label>
        <input id="confirm-all" autoComplete="off" autoCapitalize="characters" value={confirmAll} onChange={(e) => setConfirmAll(e.target.value)} className="block h-12 w-full rounded-xl border border-border bg-surface-2 px-4" />
        <button type="button" onClick={deleteAll} disabled={confirmAll.trim() !== "DELETE" || busy !== null} className="h-12 w-full rounded-xl border border-danger/40 font-medium text-danger disabled:cursor-not-allowed disabled:opacity-40">
          {busy === "all" ? "Deleting…" : "Delete all expenses"}
        </button>
      </div>

      {message && <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-good" : "text-danger"}`}>{message.text}</p>}
    </div>
  );
}
