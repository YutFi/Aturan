import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { WebhookPanel, type SecretStatus } from "@/components/setup/webhook-panel";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Setup" };

export default function SetupPage() {
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Setup</h1>
        <p className="mt-1 text-sm text-muted">Connect your iPhone so bank and wallet notifications become expenses automatically.</p>
      </header>
      <Suspense fallback={<div aria-hidden="true" className="h-64 animate-pulse rounded-2xl bg-surface" />}>
        <Webhook />
      </Suspense>
      <Link href="/parser-test" className="flex min-h-14 items-center justify-between rounded-2xl border border-border bg-surface px-4 py-3 hover:border-accent/60">
        <span>
          <span className="block font-medium">Test the parser</span>
          <span className="block text-sm text-muted">Paste a synthetic notification and preview how it&apos;s read.</span>
        </span>
        <span aria-hidden="true" className="text-muted">→</span>
      </Link>
      <p className="text-xs text-muted">Step-by-step Shortcut instructions arrive with the iOS Shortcuts guide in the next phase.</p>
    </div>
  );
}

async function Webhook() {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("webhook_secret_status");
  const status: SecretStatus = (Array.isArray(data) ? data[0] : null) ?? { has_secret: false, secret_hint: null, created_at: null, last_used_at: null };
  return (
    <>
      {error && <p role="alert" className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">Could not check your secret. Make sure the database migrations have run.</p>}
      <WebhookPanel status={status} />
    </>
  );
}
