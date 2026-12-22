import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronRight, CloudUpload, Landmark, Smartphone } from "lucide-react";
import { HomeScreenButton } from "@/components/setup/home-screen-button";
import { ShortcutGuide } from "@/components/setup/shortcut-guide";
import { WebhookPanel, type SecretStatus } from "@/components/setup/webhook-panel";
import { requireUser } from "@/lib/auth";
import { computeStatus, type SetupRow } from "@/lib/autotrack";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Setup" };

const row = "card press flex min-h-20 items-center gap-4 p-4 hover:border-accent/60";
const details = "card px-4 py-1";
const summary = "flex min-h-14 cursor-pointer items-center justify-between gap-3 font-medium";

export default function SetupPage() {
  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Setup</h1>
        <p className="mt-1 text-sm text-muted">Everything you need to get Aturan working, one short guide at a time.</p>
      </header>

      <Suspense fallback={<div aria-hidden="true" className="skeleton h-24 rounded-2xl" />}>
        <PaymentsCard />
      </Suspense>

      <Link href="/settings" className={row}>
        <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent/15 text-accent-strong"><CloudUpload size={24} /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-semibold">Back up to Google Drive</span>
          <span className="block text-sm text-muted">Keep a safe copy of every month in your own Drive.</span>
        </span>
        <ChevronRight size={20} aria-hidden="true" className="shrink-0 text-muted" />
      </Link>

      <Link href="/tax" className={row}>
        <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent/15 text-accent-strong"><Landmark size={24} /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-semibold">Plan for income tax <span className="text-sm font-normal text-muted">(optional)</span></span>
          <span className="block text-sm text-muted">Enter your yearly income for an estimate and a filing reminder. You can skip this.</span>
        </span>
        <ChevronRight size={20} aria-hidden="true" className="shrink-0 text-muted" />
      </Link>

      <HomeScreenButton variant="card" />

      <details className={details}>
        <summary className={summary}>Need your address or key again?</summary>
        <div className="pb-3">
          <Suspense fallback={<div aria-hidden="true" className="skeleton h-64 rounded-2xl" />}>
            <Webhook />
          </Suspense>
        </div>
      </details>

      <details className={details}>
        <summary className={summary}>More help</summary>
        <div className="space-y-4 pb-3">
          <ShortcutGuide />
          <Link href="/parser-test" className="card press flex min-h-14 items-center justify-between px-4 py-3 hover:border-accent/60">
            <span>
              <span className="block font-medium">Test the message reader</span>
              <span className="block text-sm text-muted">Paste a made-up notification and see how Aturan reads it.</span>
            </span>
            <span aria-hidden="true" className="text-muted">→</span>
          </Link>
        </div>
      </details>
    </div>
  );
}

async function PaymentsCard() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data } = await supabase.from("autotrack_setups").select("*").eq("user_id", user.id).maybeSingle();
  const status = computeStatus((data as SetupRow | null) ?? null);
  const copy = {
    not_configured: ["Connect your payments", "Let Aturan note down your payments for you.", "/autotrack"],
    in_progress: ["Finish connecting your payments", "You are part way there. Carry on where you stopped.", "/autotrack"],
    connected: ["Payments are set up", "Your apps and key are in place. Tap to see the steps again.", "/autotrack?step=4"],
  }[status];
  return (
    <Link href={copy[2]} className={`${row} ${status === "connected" ? "" : "border-accent/50"}`}>
      <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent/15 text-accent-strong"><Smartphone size={24} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-semibold">{copy[0]}</span>
        <span className="block text-sm text-muted">{copy[1]}</span>
      </span>
      <ChevronRight size={20} aria-hidden="true" className="shrink-0 text-muted" />
    </Link>
  );
}

async function Webhook() {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("webhook_secret_status");
  const status: SecretStatus = (Array.isArray(data) ? data[0] : null) ?? { has_secret: false, secret_hint: null, created_at: null, last_used_at: null };
  return (
    <>
      {error && <p role="alert" className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">Could not check your key. Make sure the database migrations have run.</p>}
      <WebhookPanel status={status} />
    </>
  );
}
