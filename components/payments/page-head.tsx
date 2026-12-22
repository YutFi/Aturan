import Link from "next/link";
import { ChevronLeft } from "lucide-react";

/** Title for a page under Payments, with a way back to the list. */
export function PaymentsHead({ title, intro }: { title: string; intro: string }) {
  return (
    <header>
      <Link href="/payments" className="press -ml-2 inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-sm text-muted hover:text-text">
        <ChevronLeft size={18} aria-hidden="true" /> Tax &amp; payments
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-muted">{intro}</p>
    </header>
  );
}
