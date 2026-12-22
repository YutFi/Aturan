"use client";

import { useMemo, useState } from "react";
import { MoneyInput, toNumber } from "@/components/ui/money-input";
import { computeLoan, type LoanMethod } from "@/lib/loan";
import { formatMoney } from "@/lib/money";

const rm = (n: number) => formatMoney(Math.round(n * 100), "MYR");

/** Monthly payment, total interest and a year-by-year breakdown. Nothing is saved or sent anywhere. */
export function LoanCalculator() {
  const [method, setMethod] = useState<LoanMethod>("reducing");
  const [amount, setAmount] = useState("300000");
  const [rate, setRate] = useState("4.2");
  const [years, setYears] = useState("30");

  const result = useMemo(
    () => computeLoan({ principal: toNumber(amount), annualRatePercent: toNumber(rate), months: Math.round(toNumber(years) * 12), method }),
    [amount, rate, years, method],
  );
  const maxYear = Math.max(1, ...(result?.years.map((y) => y.principalPaid + y.interestPaid) ?? []));

  return (
    <div className="space-y-5">
      <div role="radiogroup" aria-label="How the rate is quoted" className="seg grid-cols-2">
        <button type="button" role="radio" aria-checked={method === "reducing"} onClick={() => setMethod("reducing")} className="press">Reducing balance</button>
        <button type="button" role="radio" aria-checked={method === "flat"} onClick={() => setMethod("flat")} className="press">Flat rate</button>
      </div>
      <p className="-mt-2 px-1 text-xs text-muted">
        {method === "reducing" ? "Interest is charged on what you still owe. Most home and personal loans work this way." : "Interest is charged on the full amount for the whole term. Many car and hire-purchase loans work this way, so the true cost is higher than the rate sounds."}
      </p>

      <section aria-label="Your loan" className="card space-y-4 p-4">
        <MoneyInput label="Loan amount" value={amount} onChange={setAmount} />
        <div className="grid grid-cols-2 gap-3">
          <MoneyInput label={method === "flat" ? "Flat rate a year" : "Interest a year"} prefix="" suffix="%" value={rate} onChange={setRate} />
          <MoneyInput label="Years to pay" prefix="" suffix="years" value={years} onChange={setYears} />
        </div>
      </section>

      {result ? (
        <>
          <section aria-label="Your payment" aria-live="polite" className="hero-card p-5">
            <p className="hero-muted text-sm font-medium">You pay each month</p>
            <p className="money mt-1 truncate text-[2.6rem] leading-[1.1] font-bold" data-testid="loan-monthly">{rm(result.monthly)}</p>
            <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-white/20 pt-4">
              <Stat label="Total interest" value={rm(result.totalInterest)} />
              <Stat label="Total you pay back" value={rm(result.totalPaid)} />
              {method === "flat" && <Stat label="Same cost as a yearly rate of" value={`${result.effectiveRatePercent}%`} />}
              <Stat label="Interest share" value={`${Math.round((result.totalInterest / result.totalPaid) * 100)}%`} />
            </dl>
          </section>

          <section aria-label="Year by year" className="card space-y-3 p-4">
            <h2 className="section-title">Year by year</h2>
            <ul className="space-y-3">
              {result.years.map((y) => (
                <li key={y.year}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span>Year {y.year}</span>
                    <span className="text-xs text-muted">Owing after: <span className="money text-text">{rm(y.balance)}</span></span>
                  </div>
                  <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`Year ${y.year}: ${rm(y.principalPaid)} of the loan and ${rm(y.interestPaid)} of interest`}>
                    <div className="h-full bg-accent" style={{ width: `${(y.principalPaid / maxYear) * 100}%` }} />
                    <div className="h-full bg-warning/80" style={{ width: `${(y.interestPaid / maxYear) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
            <p className="flex gap-4 text-xs text-muted">
              <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-full bg-accent" />Paid off the loan</span>
              <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-full bg-warning/80" />Interest</span>
            </p>
          </section>
        </>
      ) : (
        <p className="card p-4 text-sm text-muted">Fill in the amount, the rate and the years to see the payment.</p>
      )}

      <p className="px-1 text-xs leading-relaxed text-muted">An estimate. Banks may add fees, insurance or rounding, so check the offer letter for the exact figure.</p>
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
