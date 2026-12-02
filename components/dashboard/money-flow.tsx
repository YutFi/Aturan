import { ArrowDownLeft, ArrowUpRight, Wallet } from "lucide-react";
import { CountUp } from "@/components/ui/count-up";
import { formatMoney } from "@/lib/money";
import type { MoneyFlow } from "@/lib/stats";

/**
 * This month's money in, money out and wallet top-ups, kept apart. Top-ups move your own money into
 * a wallet, so they are shown for information and never counted as spending.
 */
export function MoneyFlowCard({ flow, currency }: { flow: MoneyFlow; currency: string }) {
  const total = flow.receivedCents + flow.spentCents;
  const inShare = total > 0 ? Math.round((flow.receivedCents / total) * 100) : 0;
  const net = flow.netCents;
  return (
    <section className="card anim-rise p-4 sm:p-5" style={{ "--i": 2 } as React.CSSProperties} aria-label="Money in and out this month">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-base font-semibold">Money in and out</h2>
        <span className={`money text-sm font-semibold ${net >= 0 ? "text-good" : "text-warning"}`}>
          {net >= 0 ? "+" : "−"}{formatMoney(Math.abs(net), currency)} <span className="font-normal text-muted">left over</span>
        </span>
      </div>

      <div className="mb-4 flex h-2.5 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`Received ${inShare}% of the money that moved this month, spent ${100 - inShare}%`}>
        <div className="h-full bg-good transition-[width] duration-700" style={{ width: `${inShare}%` }} />
        <div className="h-full bg-warning/70 transition-[width] duration-700" style={{ width: `${total > 0 ? 100 - inShare : 0}%` }} />
      </div>

      <dl className="grid grid-cols-3 gap-3 text-sm">
        <Stat icon={<ArrowDownLeft size={16} aria-hidden="true" />} label="Received" value={<CountUp cents={flow.receivedCents} currency={currency} />} tone="text-good" />
        <Stat icon={<ArrowUpRight size={16} aria-hidden="true" />} label="Spent" value={<CountUp cents={flow.spentCents} currency={currency} />} tone="text-warning" />
        <Stat icon={<Wallet size={16} aria-hidden="true" />} label="Topped up" value={<CountUp cents={flow.toppedUpCents} currency={currency} />} tone="text-muted" />
      </dl>
      <p className="mt-3 text-xs text-muted">Top-ups move your own money into a wallet such as Touch &apos;n Go or Setel. They are not counted as spending.</p>
    </section>
  );
}

function Stat({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: React.ReactNode; tone: string }) {
  return (
    <div className="min-w-0">
      <dt className={`flex items-center gap-1 text-xs font-medium ${tone}`}>{icon}{label}</dt>
      <dd className="money mt-1 truncate text-base font-semibold min-[380px]:text-lg">{value}</dd>
    </div>
  );
}
