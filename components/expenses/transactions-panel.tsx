"use client";

import { ArrowDownLeft, Plus, Search, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { CategoryRule } from "@/lib/categoriser";
import { CATEGORIES, ENTRY_TYPE_LABELS, PAYMENT_METHODS, type EntryType } from "@/lib/categories";
import { dayKeyOf, monthKeyOf } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { entryTypeOf, type ExpenseRow } from "@/lib/stats";
import { brandForRow } from "@/lib/brands";
import { conversionNote } from "@/lib/fx";
import { BrandBadge } from "@/components/ui/brand-badge";
import { CategoryIcon } from "@/components/ui/category-icon";
import { Sheet } from "@/components/ui/sheet";
import { inputClass } from "@/components/ui/field";
import { ExpenseForm } from "./expense-form";
import { accountFromLabel, rowInAccount, OTHER_ACCOUNT } from "@/lib/accounts";
import { useAccountFilter } from "@/lib/use-account-filter";
import { cleanShopName, shopDisplay } from "@/lib/shop-name";

const TEST_SOURCES = new Set(["Parser test", "Setup test"]);

type Props = {
  rows: ExpenseRow[];
  timeZone: string;
  defaultCurrency: string;
  truncated?: boolean;
  rules?: CategoryRule[];
};

export function TransactionsPanel({ rows, timeZone, defaultCurrency, truncated, rules }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [method, setMethod] = useState("");
  const [month, setMonth] = useState("");
  const [kind, setKind] = useState<"" | EntryType>("");
  const [sheet, setSheet] = useState<{ mode: "add" } | { mode: "edit"; row: ExpenseRow } | null>(null);
  const [visible, setVisible] = useState(30);
  const [account, setAccount] = useAccountFilter();

  const months = useMemo(() => [...new Set(rows.map((r) => monthKeyOf(r.transaction_date, timeZone)))], [rows, timeZone]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!q || r.merchant.toLowerCase().includes(q) || cleanShopName(r.merchant).toLowerCase().includes(q)) &&
        (!kind || entryTypeOf(r) === kind) &&
        (!category || r.category === category) &&
        (!method || (method === "none" ? !r.payment_method : r.payment_method === method)) &&
        (!month || monthKeyOf(r.transaction_date, timeZone) === month) &&
        (!account || rowInAccount(r, account)),
    );
  }, [rows, query, kind, category, method, month, account, timeZone]);

  const shown = filtered.slice(0, visible);
  const groups = useMemo(() => {
    const out: Array<{ key: string; rows: ExpenseRow[] }> = [];
    for (const r of shown) {
      const key = dayKeyOf(r.transaction_date, timeZone);
      const last = out[out.length - 1];
      if (last?.key === key) last.rows.push(r);
      else out.push({ key, rows: [r] });
    }
    return out;
  }, [shown, timeZone]);

  const timeFmt = useMemo(() => new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false }), [timeZone]);
  const dayFmt = useMemo(() => new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short", year: "numeric" }), [timeZone]);
  const filtering = Boolean(query || kind || category || method || month || account);
  const accountName = account ? (account === OTHER_ACCOUNT.id ? OTHER_ACCOUNT.name : rows.map((r) => accountFromLabel(r.from_account) ?? accountFromLabel(r.to_account) ?? accountFromLabel(r.payment_method)).find((a) => a?.id === account)?.name ?? "this account") : "";

  function done() {
    setSheet(null);
    router.refresh();
  }

  return (
    <section aria-labelledby="tx-heading" className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 id="tx-heading" className="section-title">Transactions</h2>
        <button type="button" onClick={() => setSheet({ mode: "add" })} className="press inline-flex h-11 items-center gap-2 rounded-full bg-accent px-4 font-semibold text-accent-ink shadow-sm hover:bg-accent-strong">
          <Plus size={18} aria-hidden="true" /> Add
        </button>
      </div>

      {account && (
        <div role="status" className="flex items-center justify-between gap-3 rounded-2xl bg-accent/12 px-4 py-2.5 text-sm">
          <span>Showing only <strong>{accountName}</strong></span>
          <button type="button" onClick={() => setAccount("")} className="press min-h-11 px-2 font-semibold text-accent-strong">Show all</button>
        </div>
      )}

      <div className="space-y-2">
        <div role="radiogroup" aria-label="Show" className="seg grid-cols-4">
          {([["", "All"], ["expense", "Spent"], ["income", "Received"], ["topup", "Top-ups"]] as const).map(([value, label]) => (
            <button
              key={label}
              type="button"
              role="radio"
              aria-checked={kind === value}
              onClick={() => { setKind(value); setVisible(30); }}
              className="press"
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search size={18} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
          <input type="search" aria-label="Search merchants" placeholder="Search merchants" value={query} onChange={(e) => { setQuery(e.target.value); setVisible(30); }} className={`${inputClass} pl-10`} />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <select aria-label="Filter by category" value={category} onChange={(e) => { setCategory(e.target.value); setVisible(30); }} className={`${inputClass} px-2 text-sm`}>
            <option value="">Category</option>
            {CATEGORIES.map((c) => (<option key={c}>{c}</option>))}
          </select>
          <select aria-label="Filter by payment method" value={method} onChange={(e) => { setMethod(e.target.value); setVisible(30); }} className={`${inputClass} px-2 text-sm`}>
            <option value="">Method</option>
            {PAYMENT_METHODS.map((m) => (<option key={m}>{m}</option>))}
            <option value="none">Not stated</option>
          </select>
          <select aria-label="Filter by month" value={month} onChange={(e) => { setMonth(e.target.value); setVisible(30); }} className={`${inputClass} px-2 text-sm`}>
            <option value="">Month</option>
            {months.map((m) => (<option key={m} value={m}>{m}</option>))}
          </select>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-6 text-center">
          <p className="font-medium">No expenses yet</p>
          <p className="mt-1 text-sm text-muted">Add one by hand, or set up the iPhone Shortcut so they arrive on their own.</p>
        </div>
      ) : filtered.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted">No transactions match those filters.</p>
      ) : (
        <div className="space-y-4">
          {groups.map((g) => (
            <div key={g.key}>
              <h3 className="mb-1.5 flex items-baseline justify-between gap-3 px-1 text-xs font-semibold text-muted">
                <span>{dayFmt.format(new Date(g.rows[0].transaction_date))}</span>
                <DayTotal rows={g.rows} />
              </h3>
              <ul className="card divide-y divide-border overflow-hidden">
                {g.rows.map((r) => (
                  <li key={r.id}>
                    <button type="button" onClick={() => setSheet({ mode: "edit", row: r })} className="press flex min-h-[4.25rem] w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-2 active:scale-[0.99]">
                      <RowIcon row={r} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{shopDisplay(r.merchant).name}</span>
                        {shopDisplay(r.merchant).original && (
                          <span data-testid="original-name" className="block truncate text-xs text-muted">As sent: {shopDisplay(r.merchant).original}</span>
                        )}
                        <span className="block truncate text-xs text-muted">
                          {subtitle(r, timeFmt.format(new Date(r.transaction_date)))}
                          {TEST_SOURCES.has(r.source) && <span className="ml-1.5 rounded border border-warning/40 px-1 text-warning">test</span>}
                        </span>
                        {conversionNote(r) && <span data-testid="fx-note" className="block truncate text-xs text-muted">Converted from {conversionNote(r)}</span>}
                      </span>
                      <Amount row={r} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {filtered.length > visible && (
            <button type="button" onClick={() => setVisible((v) => v + 30)} className="press h-12 w-full rounded-xl border border-border bg-surface-2 font-medium">
              Show more ({filtered.length - visible} left)
            </button>
          )}
        </div>
      )}
      {truncated && <p className="text-xs text-muted">Showing your most recent 300 transactions. Everything is still counted in the totals and in the CSV export.</p>}
      {filtering && filtered.length > 0 && <p className="text-xs text-muted">{filtered.length} matching transaction{filtered.length === 1 ? "" : "s"}.</p>}

      <Sheet open={sheet !== null} onClose={() => setSheet(null)} title={sheet?.mode === "edit" ? "Edit expense" : "Add expense"}>
        {sheet && (
          <ExpenseForm
            key={sheet.mode === "edit" ? sheet.row.id : "new"}
            expense={sheet.mode === "edit" ? sheet.row : undefined}
            defaultCurrency={defaultCurrency}
            rules={rules}
            onDone={done}
          />
        )}
      </Sheet>
    </section>
  );
}


/** The brand's badge when the shop, bank or wallet is known; otherwise the category or money-in icon. */
function RowIcon({ row }: { row: ExpenseRow }) {
  const brand = brandForRow(row);
  if (brand) return <BrandBadge brand={brand} />;
  const type = entryTypeOf(row);
  if (type === "expense") return <CategoryIcon category={row.category} />;
  const Icon = type === "income" ? ArrowDownLeft : Wallet;
  return (
    <span aria-hidden="true" className={`inline-flex size-10 shrink-0 items-center justify-center rounded-xl ${type === "income" ? "bg-good/15 text-good" : "bg-surface-2 text-muted"}`}>
      <Icon size={20} strokeWidth={2.2} />
    </span>
  );
}

/** "Food & Drink · 13:45 · Maybank card" for spending; "Received · 13:45 · TEST PERSON → Maybank" for the rest. */
function subtitle(r: ExpenseRow, time: string): string {
  const type = entryTypeOf(r);
  if (type === "expense") {
    return [r.category, time, r.from_account ?? r.payment_method].filter(Boolean).join(" · ");
  }
  const path = r.from_account || r.to_account ? `${r.from_account ?? "?"} → ${r.to_account ?? "?"}` : null;
  return [ENTRY_TYPE_LABELS[type], time, path].filter(Boolean).join(" · ");
}

/** What was spent that day, shown only when every line is spending in one currency (never a mixed total). */
function DayTotal({ rows }: { rows: ExpenseRow[] }) {
  const spend = rows.filter((r) => entryTypeOf(r) === "expense");
  if (spend.length === 0 || new Set(spend.map((r) => r.currency)).size !== 1) return null;
  const cents = spend.reduce((sum, r) => sum + Math.round(Number(r.amount) * 100), 0);
  return <span className="money tabular-nums">{formatMoney(cents, spend[0].currency)}</span>;
}

function Amount({ row }: { row: ExpenseRow }) {
  const type = entryTypeOf(row);
  const text = formatMoney(Math.round(Number(row.amount) * 100), row.currency);
  if (type === "income") return <span className="money shrink-0 font-semibold text-good">+{text}</span>;
  if (type === "topup") return <span className="money shrink-0 font-semibold text-muted">{text}</span>;
  return <span className="money shrink-0 font-semibold">{text}</span>;
}
