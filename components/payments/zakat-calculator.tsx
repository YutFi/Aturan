"use client";

import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { ZAKAT_KINDS, zakat, type ZakatKind } from "@/lib/malaysia/zakat";
import { formatMoney, typedRinggitToCents } from "@/lib/money";
import { inputClass } from "@/components/ui/field";

const myr = (cents: number) => formatMoney(cents, "MYR");
const grams = (text: string) => {
  const n = Number(text.replace(/[,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const AMOUNT_LABEL: Record<"income" | "savings" | "epf", string> = {
  income: "Your income for the year (RM)",
  savings: "Savings kept for a full year (RM)",
  epf: "EPF savings (RM)",
};

/** Works out zakat for one kind at a time. Nothing is saved. */
export function ZakatCalculator() {
  const uid = useId();
  const [kind, setKind] = useState<ZakatKind>("income");
  const [amount, setAmount] = useState("");
  const [weight, setWeight] = useState("");
  const [goldPrice, setGoldPrice] = useState("");
  const [silverPrice, setSilverPrice] = useState("");

  const result = useMemo(
    () => zakat({ kind, amountCents: typedRinggitToCents(amount), grams: grams(weight), goldPriceCents: typedRinggitToCents(goldPrice), silverPriceCents: typedRinggitToCents(silverPrice) }),
    [kind, amount, weight, goldPrice, silverPrice],
  );

  const usesAmount = kind === "income" || kind === "savings" || kind === "epf";
  const usesGoldPrice = kind === "income" || kind === "savings" || kind === "gold";
  const label = "block text-sm font-medium text-text";

  let message: string;
  if (result.empty) message = "Fill in the box above to see an answer.";
  else if (result.needsPrice) message = kind === "silver" ? "Add today's silver price to check the minimum." : "Add today's gold price to check the minimum.";
  else if (result.reachesNisab === false) message = `Below the minimum of ${myr(result.nisabCents ?? 0)}, so no zakat is due on this.`;
  else if (result.nisabCents !== null) message = `Above the minimum of ${myr(result.nisabCents)}. Zakat is 2.5% of ${myr(result.baseCents)}.`;
  else message = `Zakat is 2.5% of ${myr(result.baseCents)}.`;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_minmax(0,24rem)] lg:items-start">
      <section aria-labelledby={`${uid}-result`} className="card order-first space-y-2 p-4 sm:p-5 lg:sticky lg:top-4 lg:order-last">
        <p id={`${uid}-result`} className="text-sm font-medium text-muted">Zakat to pay</p>
        <p data-testid="zakat-amount" className="money text-4xl font-semibold">{myr(result.zakatCents)}</p>
        <p role="status" data-testid="zakat-message" className="text-sm text-muted">{message}</p>
      </section>

      <section className="card space-y-4 p-4 sm:p-5" aria-label="Your figures">
        <div role="radiogroup" aria-label="What to work out" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {ZAKAT_KINDS.map((k) => (
            <button
              key={k.kind} type="button" role="radio" aria-checked={kind === k.kind} onClick={() => setKind(k.kind)}
              className={`press min-h-11 rounded-xl border px-2 text-sm font-medium ${kind === k.kind ? "border-accent bg-accent/15 text-accent-strong" : "border-border bg-surface-2 text-muted"}`}
            >
              {k.label}
            </button>
          ))}
        </div>
        <p className="text-sm text-muted">{ZAKAT_KINDS.find((k) => k.kind === kind)?.hint}.</p>

        {usesAmount && (
          <div className="space-y-1.5">
            <label htmlFor={`${uid}-amount`} className={label}>{AMOUNT_LABEL[kind as "income" | "savings" | "epf"]}</label>
            <input id={`${uid}-amount`} inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" className={inputClass} />
          </div>
        )}
        {(kind === "gold" || kind === "silver") && (
          <div className="space-y-1.5">
            <label htmlFor={`${uid}-weight`} className={label}>{kind === "gold" ? "Gold you keep (grams)" : "Silver you keep (grams)"}</label>
            <input id={`${uid}-weight`} inputMode="decimal" autoComplete="off" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="0" className={inputClass} />
          </div>
        )}
        {usesGoldPrice && (
          <div className="space-y-1.5">
            <label htmlFor={`${uid}-gold`} className={label}>Gold price today (RM per gram)</label>
            <input id={`${uid}-gold`} inputMode="decimal" autoComplete="off" value={goldPrice} onChange={(e) => setGoldPrice(e.target.value)} placeholder="0.00" className={inputClass} />
            <p className="text-xs text-muted">Used for the minimum, which is 85 g of gold. Ask your zakat office for the price they use.</p>
          </div>
        )}
        {kind === "silver" && (
          <div className="space-y-1.5">
            <label htmlFor={`${uid}-silver`} className={label}>Silver price today (RM per gram)</label>
            <input id={`${uid}-silver`} inputMode="decimal" autoComplete="off" value={silverPrice} onChange={(e) => setSilverPrice(e.target.value)} placeholder="0.00" className={inputClass} />
            <p className="text-xs text-muted">The minimum for silver is 595 g.</p>
          </div>
        )}

        <details className="text-sm">
          <summary className="press flex min-h-11 cursor-pointer list-none items-center font-semibold">Good to know</summary>
          <ul className="list-disc space-y-1.5 pl-5 text-muted">
            <li>Zakat is 2.5%. It only applies once you have at least the minimum (the nisab).</li>
            <li>Savings, gold and silver count after you have kept them for one full year.</li>
            <li>Your state zakat office sets its own minimum and what you can deduct. Check with them before you pay.</li>
            <li>Zakat you pay to an approved office can lower your income tax, ringgit for ringgit. Add it in <Link className="text-accent-strong underline" href="/payments/tax">Income tax</Link>.</li>
          </ul>
        </details>
      </section>
    </div>
  );
}
