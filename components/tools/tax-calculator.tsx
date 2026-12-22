"use client";

import { ChevronDown } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { MoneyInput, toNumber } from "@/components/ui/money-input";
import { useStoredJson } from "@/lib/use-stored-json";
import { formatMoney } from "@/lib/money";
import {
  AMOUNT_RELIEFS, CHILD_RELIEFS, FIXED_RELIEFS, GROUP_LABELS, INDIVIDUAL_RELIEF, TAX_YEARS, type ReliefGroup, type TaxYear,
} from "@/lib/malaysia/tax-data";
import { computeIncomeTax } from "@/lib/malaysia/tax";

type Form = {
  year: TaxYear;
  period: "year" | "month";
  income: string;
  reliefs: Record<string, string>;
  toggles: Record<string, boolean>;
  children: Record<string, string>;
  donations: string;
  zakat: string;
  paid: string;
};

const EMPTY: Form = { year: "2025", period: "year", income: "", reliefs: {}, toggles: {}, children: {}, donations: "", zakat: "", paid: "" };
const rm = (n: number) => formatMoney(Math.round(n * 100), "MYR");
const GROUPS: ReliefGroup[] = ["saving", "health", "learning", "living", "family"];

/**
 * Estimate of a Malaysian resident's income tax. Everything typed here stays on this phone
 * (localStorage); nothing is sent to Aturan's server and nothing is added to the expense data.
 */
export function TaxCalculator() {
  const [form, setForm] = useStoredJson<Form>("aturan-tax-v1", EMPTY);
  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });

  const result = useMemo(() => {
    const typed = toNumber(form.income);
    const children = Object.fromEntries(CHILD_RELIEFS.map((c) => [c.id, toNumber(form.children[c.id])]));
    return computeIncomeTax({
      income: form.period === "month" ? typed * 12 : typed,
      reliefs: Object.fromEntries(Object.entries(form.reliefs).map(([k, v]) => [k, toNumber(v)])),
      toggles: form.toggles,
      children,
      donations: toNumber(form.donations),
      zakat: toNumber(form.zakat),
      paidAlready: toNumber(form.paid),
    });
  }, [form]);

  const hasIncome = result.income > 0;
  const year = TAX_YEARS.find((y) => y.year === form.year) ?? TAX_YEARS[0];
  const topTax = Math.max(1, ...result.bands.map((b) => b.tax));

  return (
    <div className="space-y-5">
      <div role="radiogroup" aria-label="Tax year" className="seg grid-cols-2">
        {TAX_YEARS.map((y) => (
          <button key={y.year} type="button" role="radio" aria-checked={form.year === y.year} onClick={() => set({ year: y.year })} className="press">
            YA {y.year}
          </button>
        ))}
      </div>
      <p className="-mt-2 px-1 text-xs text-muted">{year.note}</p>

      <section aria-label="Your estimate" aria-live="polite" className="hero-card p-5">
        <p className="hero-muted text-sm font-medium">Estimated tax for YA {form.year}</p>
        <p className="money mt-1 truncate text-[2.6rem] leading-[1.1] font-bold" data-testid="tax-payable">{rm(result.taxPayable)}</p>
        <p className="hero-muted mt-0.5 text-xs">
          {!hasIncome ? "Add your income below to see your estimate." : result.taxPayable === 0 ? "Nothing to pay on these numbers." : `About ${(result.effectiveRate * 100).toFixed(1)}% of your income`}
        </p>
        <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-white/20 pt-4">
          <Stat label="Chargeable income" value={rm(result.chargeable)} />
          <Stat label="Next ringgit taxed at" value={`${Math.round(result.marginalRate * 100)}%`} />
          <Stat label="Reliefs used" value={rm(result.totalRelief + result.donationsAllowed)} />
          {result.paidAlready > 0 ? (
            <Stat label={result.balance > 0 ? "Still to pay" : result.balance < 0 ? "Refund due" : "Settled"} value={rm(Math.abs(result.balance))} />
          ) : (
            <Stat label="Rebates" value={rm(result.rebate + result.zakatRebate)} />
          )}
        </dl>
      </section>

      <Section title="Your income" open>
        <div role="radiogroup" aria-label="Income period" className="seg grid-cols-2">
          {(["year", "month"] as const).map((p) => (
            <button key={p} type="button" role="radio" aria-checked={form.period === p} onClick={() => set({ period: p })} className="press">{p === "year" ? "Per year" : "Per month"}</button>
          ))}
        </div>
        <MoneyInput label={form.period === "year" ? "Total income for the year" : "Income per month"} hint={form.period === "year" ? "Salary, bonus and any other taxable income, before tax." : `Counted as 12 months: ${rm(toNumber(form.income) * 12)} a year. Add a bonus by using the yearly figure instead.`} value={form.income} onChange={(income) => set({ income })} />
        <MoneyInput label="Tax already deducted (PCB or MTD)" hint="The total your employer deducted for the year. It is taken off what you owe." value={form.paid} onChange={(paid) => set({ paid })} />
      </Section>

      <Section title="Reliefs">
        <p className="text-xs text-muted">You get RM{INDIVIDUAL_RELIEF.toLocaleString("en-MY")} for yourself automatically. Add only what you actually paid, with receipts kept. Each box stops at the limit LHDN allows.</p>
        {FIXED_RELIEFS.map((f) => (
          <label key={f.id} className="flex min-h-12 items-start gap-3 rounded-xl py-2">
            <input type="checkbox" checked={Boolean(form.toggles[f.id])} onChange={(e) => set({ toggles: { ...form.toggles, [f.id]: e.target.checked } })} className="mt-0.5 size-5 shrink-0 accent-[var(--accent)]" />
            <span><span className="block text-sm font-medium">{f.label}</span><span className="block text-xs text-muted">{f.hint}</span></span>
          </label>
        ))}
        {CHILD_RELIEFS.map((c) => (
          <MoneyInput key={c.id} label={c.label} hint={c.hint} prefix="" suffix="children" placeholder="0" value={form.children[c.id] ?? ""} onChange={(v) => set({ children: { ...form.children, [c.id]: v.replace(/\D/g, "").slice(0, 2) } })} />
        ))}
        {GROUPS.map((g) => {
          const list = AMOUNT_RELIEFS.filter((r) => r.group === g);
          if (list.length === 0) return null;
          return (
            <div key={g} className="space-y-3 border-t border-border pt-4">
              <h3 className="text-sm font-semibold text-muted">{GROUP_LABELS[g]}</h3>
              {list.map((r) => (
                <MoneyInput key={r.id} label={r.label} hint={r.hint} value={form.reliefs[r.id] ?? ""} onChange={(v) => set({ reliefs: { ...form.reliefs, [r.id]: v } })} />
              ))}
            </div>
          );
        })}
      </Section>

      <Section title="Gifts and zakat">
        <MoneyInput label="Donations to approved bodies" hint="Deducted from income, up to 10% of it." value={form.donations} onChange={(donations) => set({ donations })} />
        <MoneyInput label="Zakat or fitrah paid" hint="Comes straight off your tax. It cannot make tax go below zero." value={form.zakat} onChange={(zakat) => set({ zakat })} />
      </Section>

      {result.bands.length > 0 && (
        <section aria-label="Where the tax comes from" className="card space-y-3 p-4">
          <h2 className="section-title">Where the tax comes from</h2>
          <ul className="space-y-2.5">
            {result.bands.map((b) => (
              <li key={b.from}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate">{Math.round(b.rate * 100)}% on {rm(b.taxed)}</span>
                  <span className="money shrink-0 font-semibold">{rm(b.tax)}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2" role="presentation">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(b.tax > 0 ? 3 : 0, (b.tax / topTax) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
          {result.rebate > 0 && <p className="text-xs text-muted">Then the RM400 personal rebate comes off, because chargeable income is RM35,000 or less.</p>}
        </section>
      )}

      <p className="px-1 text-xs leading-relaxed text-muted">
        An estimate for a Malaysian tax resident, from LHDN&apos;s YA 2025 rates and relief limits. It leaves out rebates for special cases and anything proposed in Budget 2027 that is not yet law. Your numbers stay on this phone. Check with LHDN or a tax adviser before filing.
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="hero-muted text-xs">{label}</dt>
      <dd className="money mt-0.5 truncate text-lg font-bold">{value}</dd>
    </div>
  );
}

function Section({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="card group">
      <summary className="press flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <h2 className="section-title">{title}</h2>
        <ChevronDown size={20} aria-hidden="true" className="text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-4 px-4 pb-5">{children}</div>
    </details>
  );
}
