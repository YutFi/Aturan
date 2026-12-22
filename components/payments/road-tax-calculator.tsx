"use client";

import { useId, useState } from "react";
import { roadTaxSaloonPeninsular } from "@/lib/malaysia/road-tax";
import { formatMoney } from "@/lib/money";
import { inputClass } from "@/components/ui/field";

/** Yearly road tax for a saloon car in West Malaysia. Nothing is saved. */
export function RoadTaxCalculator() {
  const uid = useId();
  const [cc, setCc] = useState("");
  const typed = Number(cc.replace(/[,\s]/g, ""));
  const cents = cc.trim() === "" ? null : roadTaxSaloonPeninsular(typed);
  const bad = cc.trim() !== "" && cents === null;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_minmax(0,24rem)] lg:items-start">
      <section aria-labelledby={`${uid}-result`} className="card order-first space-y-2 p-4 sm:p-5 lg:sticky lg:top-4 lg:order-last">
        <p id={`${uid}-result`} className="text-sm font-medium text-muted">Road tax for one year</p>
        <p data-testid="road-tax-amount" className="money text-4xl font-semibold">{formatMoney(cents ?? 0, "MYR")}</p>
        <p role="status" data-testid="road-tax-message" className="text-sm text-muted">
          {bad ? "Enter your engine size in cc, like 1498." : cents === null ? "Enter your engine size to see the amount." : "The amount MyJPJ shows when you renew is the final one."}
        </p>
      </section>

      <section className="card space-y-4 p-4 sm:p-5" aria-label="Your car">
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-cc`} className="block text-sm font-medium text-text">Engine size (cc)</label>
          <input id={`${uid}-cc`} inputMode="numeric" autoComplete="off" value={cc} onChange={(e) => setCc(e.target.value)} placeholder="1498" aria-invalid={bad || undefined} className={inputClass} />
          <p className="text-xs text-muted">It is on your car grant or on the car label.</p>
        </div>
        <details className="text-sm">
          <summary className="press flex min-h-11 cursor-pointer list-none items-center font-semibold">Good to know</summary>
          <ul className="list-disc space-y-1.5 pl-5 text-muted">
            <li>For petrol or diesel saloon cars in West Malaysia, owned by a person.</li>
            <li>SUVs, MPVs, company cars, electric cars and cars in Sabah, Sarawak, Labuan or Langkawi pay other amounts.</li>
            <li>Rates are from JPJ. Check MyJPJ before you pay.</li>
          </ul>
        </details>
      </section>
    </div>
  );
}
