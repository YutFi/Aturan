"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BellRing, CalendarPlus, ChevronDown, Info } from "lucide-react";
import { Panel } from "@/components/dashboard/panel";
import { Field, inputClass } from "@/components/ui/field";
import { describeDbError } from "@/lib/db-error";
import { estimateTax, type TaxInput } from "@/lib/malaysia/income-tax";
import { DEFAULT_TAX_YEAR, TAX_YEARS, YA2025, taxYearData } from "@/lib/malaysia/tax-data";
import { FILING_LABELS, effectiveDeadline, isIsoDay, taxReminder, type FilingType } from "@/lib/malaysia/tax-deadlines";
import { rowFromInput, type TaxProfileRow } from "@/lib/malaysia/tax-profile";
import { shortDate } from "@/lib/recurring";
import { formatMoney, toCents } from "@/lib/money";
import { createClient } from "@/lib/supabase/client";

const myr = (cents: number) => formatMoney(cents, "MYR");
const checkbox = "size-5 shrink-0 rounded border-border accent-[var(--accent)]";
const btn = "press inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-60";

/** "60,000.50" and "RM 60000" both work; anything else counts as zero. */
function amountToCents(text: string): number {
  const cleaned = text.replace(/RM/gi, "").replace(/[,\s]/g, "");
  if (cleaned === "" || !/^\d*\.?\d*$/.test(cleaned)) return 0;
  return toCents(cleaned);
}
function wholeNumber(text: string): number {
  const n = Number.parseInt(text, 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 30) : 0;
}
const text = (v: number | string | null | undefined) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) && n > 0 ? String(n) : "";
};

type Form = {
  income: string;
  paid: string;
  other: string;
  zakat: string;
  spouse: boolean;
  disabled: boolean;
  kids: string;
  kidsEd: string;
  claims: Record<string, string>;
  filingType: FilingType;
  /** Empty means "LHDN's usual date". */
  deadline: string;
  remindersOn: boolean;
  filed: boolean;
};
const empty: Form = {
  income: "", paid: "", other: "", zakat: "", spouse: false, disabled: false, kids: "", kidsEd: "", claims: {},
  filingType: "employment", deadline: "", remindersOn: true, filed: false,
};

function formFromRow(row: TaxProfileRow | undefined): Form {
  if (!row) return empty;
  return {
    income: text(row.income), paid: text(row.tax_paid), other: text(row.other_deductions), zakat: text(row.zakat),
    spouse: row.spouse, disabled: row.disabled, kids: text(row.kids), kidsEd: text(row.kids_ed),
    claims: Object.fromEntries(Object.entries(row.claims ?? {}).map(([k, v]) => [k, text(v)])),
    filingType: row.filing_type, deadline: row.deadline ?? "", remindersOn: row.reminders_on, filed: row.filed,
  };
}

/** The newest year the person saved, or the year most people are estimating now. */
function startingYear(saved: TaxProfileRow[]): number {
  const newest = saved.find((r) => taxYearData(r.ya));
  return newest ? newest.ya : DEFAULT_TAX_YEAR;
}

type Props = {
  /** Figures the person saved earlier, one per year. */
  saved: TaxProfileRow[];
  /** False until the database update has been run; the page then works as a calculator only. */
  canSave: boolean;
  /** Today's date in the person's time zone, like "2026-12-22". */
  today: string;
};

/** A personal income tax estimate for a Malaysian resident, with optional saved figures and a filing reminder. */
export function TaxEstimator({ saved, canSave, today }: Props) {
  const router = useRouter();
  const [year, setYear] = useState<number>(() => startingYear(saved));
  const [form, setForm] = useState<Form>(() => formFromRow(saved.find((r) => r.ya === startingYear(saved))));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));

  const data = taxYearData(year) ?? YA2025;
  const savedRow = saved.find((r) => r.ya === year);

  const input = useMemo<TaxInput>(
    () => ({
      incomeCents: amountToCents(form.income),
      otherDeductionsCents: amountToCents(form.other),
      reliefClaimsCents: Object.fromEntries(Object.entries(form.claims).map(([k, v]) => [k, amountToCents(v)])),
      hasSpouseRelief: form.spouse,
      disabledSelf: form.disabled,
      childrenUnder18: wholeNumber(form.kids),
      childrenHigherEd: wholeNumber(form.kidsEd),
      taxPaidCents: amountToCents(form.paid),
      zakatCents: amountToCents(form.zakat),
    }),
    [form],
  );
  const result = useMemo(() => estimateTax(input, data), [input, data]);

  const due = effectiveDeadline(year, form.filingType, form.deadline || null);
  const reminder = due ? taxReminder(year, due, today) : null;
  const deadlineInvalid = form.deadline !== "" && !isIsoDay(form.deadline);

  const hasIncome = result.incomeCents > 0;
  const owes = result.balanceCents > 0;
  const refund = result.balanceCents < 0;

  function changeYear(next: number) {
    setYear(next);
    setForm(formFromRow(saved.find((r) => r.ya === next)));
    setMessage(null);
  }

  async function save() {
    if (deadlineInvalid) {
      setMessage({ tone: "error", text: "That filing date is not a real date." });
      return;
    }
    setBusy(true);
    setMessage(null);
    const values = rowFromInput(input, { ya: year, filingType: form.filingType, deadline: form.deadline || null, remindersOn: form.remindersOn, filed: form.filed });
    const table = createClient().from("tax_profiles");
    const { ya: _ya, ...changes } = values;
    void _ya;
    const { error } = savedRow ? await table.update(changes).eq("ya", year) : await table.insert(values);
    setBusy(false);
    if (error) {
      setMessage({ tone: "error", text: `Could not save. ${describeDbError(error)}`.trim() });
      return;
    }
    setMessage({ tone: "ok", text: "Saved to your account. Only you can see it." });
    router.refresh();
  }

  async function removeSaved() {
    setBusy(true);
    setMessage(null);
    const { error } = await createClient().from("tax_profiles").delete().eq("ya", year);
    setBusy(false);
    if (error) {
      setMessage({ tone: "error", text: `Could not remove it. ${describeDbError(error)}`.trim() });
      return;
    }
    setForm(empty);
    setMessage({ tone: "ok", text: "Removed your saved tax figures." });
    router.refresh();
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_minmax(0,24rem)] lg:items-start">
      <section aria-labelledby="tax-result" className="card order-first space-y-4 p-4 sm:p-5 lg:sticky lg:top-4 lg:order-last">
        <div>
          <p id="tax-result" className="text-sm font-medium text-muted">Estimated tax for {data.label}</p>
          <p data-testid="tax-payable" className="money mt-1 text-4xl font-semibold">{myr(result.taxPayableCents)}</p>
          <p className="mt-1 text-sm text-muted" data-testid="tax-balance" role="status">
            {!hasIncome
              ? "Add your yearly income to see an estimate."
              : owes
                ? `About ${myr(result.balanceCents)} still to pay after what you already paid.`
                : refund
                  ? `You may get about ${myr(-result.balanceCents)} back.`
                  : result.taxPayableCents === 0
                    ? "No tax to pay on these figures."
                    : "What you already paid matches the estimate."}
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-x-3 gap-y-3 text-sm">
          <Stat label="Taxable income" value={myr(result.incomeCents)} />
          <Stat label="Reliefs and deductions" value={myr(result.totalReliefCents + result.otherDeductionsCents)} />
          <Stat label="Chargeable income" value={myr(result.chargeableCents)} testId="tax-chargeable" />
          <Stat label="Already paid" value={myr(result.taxPaidCents)} />
          <Stat label="Average rate" value={result.effectiveRatePercent === null ? "—" : `${result.effectiveRatePercent}%`} />
          <Stat label="Next ringgit taxed at" value={hasIncome ? `${result.marginalRatePercent}%` : "—"} />
        </dl>

        {result.bands.length > 0 && (
          <details className="group">
            <summary className="press flex min-h-11 cursor-pointer list-none items-center justify-between text-sm font-semibold">
              How it adds up
              <ChevronDown size={18} aria-hidden="true" className="text-muted transition-transform group-open:rotate-180" />
            </summary>
            <ul className="divide-y divide-border text-sm">
              {result.bands.map((b) => (
                <li key={b.from} className="flex items-center justify-between gap-3 py-1.5">
                  <span className="text-muted">
                    {b.ratePercent}% on {myr(b.incomeCents)}
                  </span>
                  <span className="money font-medium">{myr(b.taxCents)}</span>
                </li>
              ))}
              {result.rebateCents > 0 && (
                <li className="flex items-center justify-between gap-3 py-1.5">
                  <span className="text-muted">Rebate (chargeable income RM{data.rebateThreshold.toLocaleString("en-MY")} or less)</span>
                  <span className="money font-medium text-good">−{myr(result.rebateCents)}</span>
                </li>
              )}
              {result.zakatRebateCents > 0 && (
                <li className="flex items-center justify-between gap-3 py-1.5">
                  <span className="text-muted">Zakat, ringgit for ringgit</span>
                  <span className="money font-medium text-good">−{myr(result.zakatRebateCents)}</span>
                </li>
              )}
            </ul>
          </details>
        )}

        <p className="flex gap-2 rounded-xl bg-surface-2 px-3 py-2.5 text-xs text-muted">
          <Info size={16} aria-hidden="true" className="mt-px shrink-0" />
          <span>
            An estimate to help you plan, not tax advice or your tax bill. Check your figures against your EA form and file through LHDN&apos;s MyTax.
          </span>
        </p>
      </section>

      <div className="space-y-4">
        <Panel title="Your year">
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="tax-year" className="block text-sm font-medium">Tax year</label>
              <select id="tax-year" className={inputClass} value={year} onChange={(e) => changeYear(Number(e.target.value))}>
                {TAX_YEARS.map((y) => (
                  <option key={y.year} value={y.year}>{y.label} (income earned in {y.year}{y.year === DEFAULT_TAX_YEAR ? ", filed in 2027" : ", filed in 2026"})</option>
                ))}
              </select>
              {data.ratesStatus === "assumed" && (
                <p className="text-xs text-muted">LHDN has not published {data.label} rates yet, so Aturan uses the YA 2025 table until it does.</p>
              )}
            </div>
            <Field label="Yearly taxable income (RM)" name="income" inputMode="decimal" placeholder="e.g. 60000" autoComplete="off"
              hint="Salary, bonus and other income that is taxed, before reliefs." value={form.income} onChange={(e) => set("income", e.target.value)} />
            <Field label="Tax already paid (RM)" name="paid" inputMode="decimal" placeholder="e.g. 1000" autoComplete="off"
              hint="Total PCB / MTD deducted by your employer, plus any instalments." value={form.paid} onChange={(e) => set("paid", e.target.value)} />
            <Field label="Zakat and fitrah paid (RM)" name="zakat" inputMode="decimal" placeholder="0" autoComplete="off"
              hint="Optional. Taken off your tax ringgit for ringgit, up to the tax you owe." value={form.zakat} onChange={(e) => set("zakat", e.target.value)} />
          </div>
        </Panel>

        <Panel title="Family">
          <div className="space-y-4">
            <p className="text-sm text-muted">You get RM{data.selfRelief.toLocaleString("en-MY")} personal relief automatically.</p>
            <Toggle label={`Spouse with no income (RM${data.spouseRelief.toLocaleString("en-MY")})`} checked={form.spouse} onChange={(v) => set("spouse", v)} />
            <Toggle label={`I am a disabled individual (RM${data.disabledSelfRelief.toLocaleString("en-MY")})`} checked={form.disabled} onChange={(v) => set("disabled", v)} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Children under 18" name="kids" inputMode="numeric" placeholder="0" autoComplete="off"
                hint={`RM${data.childRelief.toLocaleString("en-MY")} each`} value={form.kids} onChange={(e) => set("kids", e.target.value)} />
              <Field label="Children in higher education" name="kidsEd" inputMode="numeric" placeholder="0" autoComplete="off"
                hint={`RM${data.childHigherEdRelief.toLocaleString("en-MY")} each`} value={form.kidsEd} onChange={(e) => set("kidsEd", e.target.value)} />
            </div>
          </div>
        </Panel>

        <Panel title="Reliefs you paid for">
          <p className="mb-3 text-sm text-muted">Type what you spent in the year. Each line is limited to its yearly cap, so typing more is safe.</p>
          <div className="space-y-4">
            {data.reliefs.map((def) => {
              const line = result.reliefLines.find((l) => l.label === def.label);
              const over = line && line.claimedCents > line.allowedCents;
              return (
                <Field key={def.key} label={def.label} name={`relief-${def.key}`} inputMode="decimal" placeholder="0" autoComplete="off"
                  hint={over ? `${def.hint} Counted as ${myr(line.allowedCents)}.` : def.hint}
                  value={form.claims[def.key] ?? ""} onChange={(e) => set("claims", { ...form.claims, [def.key]: e.target.value })} />
              );
            })}
            <Field label="Other deductions (RM)" name="other" inputMode="decimal" placeholder="0" autoComplete="off"
              hint="Approved donations and similar, taken off your income." value={form.other} onChange={(e) => set("other", e.target.value)} />
          </div>
          <button type="button" onClick={() => setForm(empty)} className={`${btn} mt-5 border border-border bg-surface-2 hover:border-accent/60`}>
            Clear everything
          </button>
        </Panel>

        <Panel title="Remind me to file">
          <div className="space-y-4">
            {reminder && (
              <p data-testid="tax-reminder-preview" className="flex gap-3 rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm">
                <BellRing size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-accent-strong" />
                <span>
                  <span className="block font-medium">{reminder.title}</span>
                  <span className="block text-muted">{reminder.detail || "The usual dates are 15 May for employment income and 15 July for business income."}</span>
                </span>
              </p>
            )}
            <div className="space-y-1.5">
              <label htmlFor="tax-filing" className="block text-sm font-medium">What kind of return do you file?</label>
              <select id="tax-filing" className={inputClass} value={form.filingType} onChange={(e) => set("filingType", e.target.value as FilingType)}>
                {(Object.keys(FILING_LABELS) as FilingType[]).map((k) => (<option key={k} value={k}>{FILING_LABELS[k]}</option>))}
              </select>
            </div>
            <Field label="Filing date" name="deadline" type="date" value={form.deadline || (effectiveDeadline(year, form.filingType, null) ?? "")}
              onChange={(e) => set("deadline", e.target.value)} error={deadlineInvalid ? "That is not a real date." : undefined}
              hint={`LHDN's usual e-Filing date. If LHDN moves it, change it here.${due ? ` Showing ${shortDate(due, true)}.` : ""}`} />
            <Toggle label="Remind me on the dashboard before the date" checked={form.remindersOn} onChange={(v) => set("remindersOn", v)} />
            <Toggle label="I have already filed and paid for this year" checked={form.filed} onChange={(v) => set("filed", v)} />
            {due && (
              <a href={`/api/tax/calendar?year=${year}&due=${due}`} className={`${btn} border border-border bg-surface-2 hover:border-accent/60`}>
                <CalendarPlus size={18} aria-hidden="true" /> Add to my calendar
              </a>
            )}
            <p className="text-xs text-muted">The calendar file reminds you 30, 14, 7 and 3 days before and on the day, then 1 and 7 days after in case it is still open.</p>

            {canSave ? (
              <div className="space-y-3 border-t border-border pt-4">
                <p className="text-sm text-muted">
                  {savedRow ? "Your figures for this year are saved to your account." : "Nothing is saved until you press Save. Saved figures are private to your account and are not shared."}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={save} disabled={busy} className={`${btn} bg-accent text-accent-ink shadow-sm hover:bg-accent-strong`}>
                    {busy ? "Saving…" : savedRow ? "Save changes" : "Save my figures and reminder"}
                  </button>
                  {savedRow && (
                    <button type="button" onClick={removeSaved} disabled={busy} className={`${btn} border border-border text-muted hover:text-text`}>
                      Remove saved figures
                    </button>
                  )}
                </div>
                {message && (
                  <p role={message.tone === "error" ? "alert" : "status"} data-testid="tax-save-message" className={`text-sm ${message.tone === "error" ? "text-danger" : "text-good"}`}>
                    {message.text}
                  </p>
                )}
              </div>
            ) : (
              <p role="status" className="rounded-xl border border-dashed border-border px-4 py-3 text-sm text-muted">
                Saving needs a one-time database update that has not been run yet. The estimate and the calendar file still work.
              </p>
            )}
          </div>
        </Panel>

        <section className="card space-y-2 p-4 text-sm text-muted sm:p-5" aria-label="What this covers">
          <h2 className="text-base font-semibold text-text">What this covers</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Malaysian tax residents, using the LHDN resident rates (the same table applies to YA 2023 to 2025).</li>
            <li>Budget 2027 changes, such as a higher personal relief, are proposals and not law yet, so they are not used.</li>
            <li>Not included yet: housing loan interest and income that is taxed separately.</li>
            <li>Nothing is saved unless you press Save, and what you save stays in your own account.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd data-testid={testId} className="money mt-0.5 font-semibold">{value}</dd>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
      <input type="checkbox" className={checkbox} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

