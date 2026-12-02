import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Setup" };

export default function SetupPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Setup</h1>
      <Suspense fallback={null}>
        <Guard />
      </Suspense>
      <p className="text-sm text-muted">
        Your webhook secret, copy button and Shortcut instructions arrive in a later phase.
      </p>
      <Link
        href="/parser-test"
        className="flex min-h-14 items-center justify-between rounded-2xl border border-border bg-surface px-4 py-3 hover:border-accent/60"
      >
        <span>
          <span className="block font-medium">Test the parser</span>
          <span className="block text-sm text-muted">Paste a synthetic notification and preview how it&apos;s read.</span>
        </span>
        <span aria-hidden="true" className="text-muted">→</span>
      </Link>
    </div>
  );
}

async function Guard() {
  await requireUser();
  return null;
}
