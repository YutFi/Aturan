import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { HomeScreenButton } from "@/components/setup/home-screen-button";
import { WebhookPanel, type SecretStatus } from "@/components/setup/webhook-panel";
import { ShortcutGuide } from "@/components/setup/shortcut-guide";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Setup" };

export default function SetupPage() {
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Setup</h1>
        <p className="mt-1 text-sm text-muted">Follow the five steps below, one at a time. It takes about ten minutes and you only do it once.</p>
      </header>
      <HomeScreenButton variant="card" />
      <ShortcutGuide
        stepTwo={
          <Suspense fallback={<div aria-hidden="true" className="skeleton h-64 rounded-2xl" />}>
            <Webhook />
          </Suspense>
        }
      />
      <Link href="/autotrack" className="card press flex min-h-14 items-center justify-between px-4 py-3 hover:border-accent/60">
        <span>
          <span className="block font-medium">AutoTrack guide</span>
          <span className="block text-sm text-muted">A picture-by-picture walkthrough, with a real test at the end.</span>
        </span>
        <span aria-hidden="true" className="text-muted">→</span>
      </Link>
      <Link href="/parser-test" className="card press flex min-h-14 items-center justify-between px-4 py-3 hover:border-accent/60">
        <span>
          <span className="block font-medium">Test the parser</span>
          <span className="block text-sm text-muted">Paste a synthetic notification and preview how it&apos;s read.</span>
        </span>
        <span aria-hidden="true" className="text-muted">→</span>
      </Link>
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
