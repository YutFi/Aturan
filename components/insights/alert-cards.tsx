import type { CSSProperties } from "react";
import Link from "next/link";
import { CopyPlus, ReceiptText, TrendingUp, type LucideIcon } from "lucide-react";
import type { Alert, AlertKind } from "@/lib/alerts";

const ICON: Record<AlertKind, LucideIcon> = {
  "odd-payment": ReceiptText,
  "double-charge": CopyPlus,
  "bill-price-up": TrendingUp,
};

/** "Take a second look" cards for unusual payments and bills that cost more. */
export function AlertCards({ alerts, heading = "Worth a second look" }: { alerts: Alert[]; heading?: string }) {
  if (alerts.length === 0) return null;
  return (
    <section aria-labelledby="alerts-title" className="space-y-3" data-testid="alerts">
      <h2 id="alerts-title" className="text-base font-semibold">{heading}</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {alerts.map((a, i) => {
          const Icon = ICON[a.kind];
          return (
            <li key={a.id} data-kind={a.kind} className="card anim-rise flex gap-3 border-warning/35 p-4" style={{ "--i": i } as CSSProperties}>
              <span aria-hidden="true" className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-warning/15 text-warning">
                <Icon size={20} strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <p className="sr-only">Heads up:</p>
                <p className="font-semibold leading-snug">{a.title}</p>
                <p className="mt-0.5 text-sm text-muted">{a.text}</p>
                {a.href && (
                  <Link href={a.href} className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-accent-strong">
                    Update the bill
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
