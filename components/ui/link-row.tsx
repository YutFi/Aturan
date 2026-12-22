import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

/** A big, tappable card with an icon, a short title and one short line. Used for the main choices. */
export function LinkRow({ href, icon, title, hint, highlight }: { href: string; icon: ReactNode; title: string; hint: string; highlight?: boolean }) {
  return (
    <Link href={href} className={`card press flex min-h-20 items-center gap-4 p-4 hover:border-accent/60 ${highlight ? "border-accent/50" : ""}`}>
      <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent/15 text-accent-strong">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-semibold">{title}</span>
        <span className="block text-sm text-muted">{hint}</span>
      </span>
      <ChevronRight size={20} aria-hidden="true" className="shrink-0 text-muted" />
    </Link>
  );
}
