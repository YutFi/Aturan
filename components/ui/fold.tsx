import type { ReactNode } from "react";

/** A row that opens to show more. Keeps long or rarely used things out of the way until they are needed. */
export function Fold({ title, hint, danger, children }: { title: string; hint?: string; danger?: boolean; children: ReactNode }) {
  return (
    <details className="group border-b border-border/60 last:border-0">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 py-2 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className={`block font-medium ${danger ? "text-danger" : ""}`}>{title}</span>
          {hint && <span className="block text-sm text-muted">{hint}</span>}
        </span>
        <span aria-hidden="true" className="shrink-0 text-muted transition-transform group-open:rotate-90">›</span>
      </summary>
      <div className="pb-4 pt-1">{children}</div>
    </details>
  );
}
