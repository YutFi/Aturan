import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";

type Tone = "ok" | "warn";

/** One item on the Tax & payments page. Same card shape as a budget: title, one big line, a bar, one short sentence. */
export function PaymentCard({
  href, icon, title, subtitle, big, bigNote, percent, note, tone = "ok", testId,
}: {
  href: string;
  icon: ReactNode;
  title: string;
  subtitle: string;
  big: string;
  bigNote?: string;
  /** 0 to 100. Leave out when there is nothing to measure. */
  percent?: number;
  note: string;
  tone?: Tone;
  testId?: string;
}) {
  return (
    <li>
      <Link href={href} data-testid={testId} className={`card press block p-4 hover:border-accent/60 ${tone === "warn" ? "!border-warning/50" : ""}`}>
        <div className="flex items-start gap-3">
          <span aria-hidden="true" className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent-strong">{icon}</span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-semibold">{title}</h2>
            <p className="text-xs text-muted">{subtitle}</p>
          </div>
          <ChevronRight size={18} aria-hidden="true" className="mt-1 shrink-0 text-muted" />
        </div>
        <div className="mt-3 flex items-baseline justify-between gap-2">
          <span className="text-xl font-semibold tabular-nums">{big}</span>
          {bigNote && <span className="text-sm tabular-nums text-muted">{bigNote}</span>}
        </div>
        {percent !== undefined && (
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, percent)} aria-label={`${title} paid so far`}>
            <div className="h-full rounded-full" style={{ width: `${Math.min(100, percent)}%`, background: tone === "warn" ? "var(--warning)" : "var(--accent)" }} />
          </div>
        )}
        <p className={`mt-2 text-sm ${tone === "warn" ? "text-warning" : "text-muted"}`}>{note}</p>
      </Link>
    </li>
  );
}
