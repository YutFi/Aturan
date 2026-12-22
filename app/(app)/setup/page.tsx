import type { Metadata } from "next";
import { Suspense } from "react";
import { CloudUpload, FlaskConical, LifeBuoy, Smartphone } from "lucide-react";
import { HomeScreenButton } from "@/components/setup/home-screen-button";
import { ShortcutGuide } from "@/components/setup/shortcut-guide";
import { WebhookPanel, type SecretStatus } from "@/components/setup/webhook-panel";
import { Fold } from "@/components/ui/fold";
import { LinkRow } from "@/components/ui/link-row";
import { requireUser } from "@/lib/auth";
import { computeStatus, type SetupRow } from "@/lib/autotrack";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Setup" };

export default function SetupPage() {
  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Setup</h1>
        <p className="mt-1 text-sm text-muted">Get Aturan ready in a few taps.</p>
      </header>

      <LinkRow href="/setup/assistant" icon={<LifeBuoy size={24} />} title="Help me finish setup" hint="Shows the one next step and answers common questions." />

      <Suspense fallback={<div aria-hidden="true" className="skeleton h-24 rounded-2xl" />}>
        <PaymentsCard />
      </Suspense>

      <LinkRow href="/settings" icon={<CloudUpload size={24} />} title="Back up to Google Drive" hint="Keep a safe copy of each month." />

      <HomeScreenButton variant="card" />

      <div className="card px-4">
        <Fold title="Need your key again?">
          <Suspense fallback={<div aria-hidden="true" className="skeleton h-64 rounded-2xl" />}>
            <Webhook />
          </Suspense>
        </Fold>
        <Fold title="More help">
          <div className="space-y-4">
            <ShortcutGuide />
            <LinkRow href="/parser-test" icon={<FlaskConical size={22} />} title="Try a test message" hint="See how Aturan reads a made-up alert." />
          </div>
        </Fold>
      </div>
    </div>
  );
}

async function PaymentsCard() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data } = await supabase.from("autotrack_setups").select("*").eq("user_id", user.id).maybeSingle();
  const status = computeStatus((data as SetupRow | null) ?? null);
  const copy = {
    not_configured: ["Connect your payments", "Let Aturan add your payments for you.", "/autotrack"],
    in_progress: ["Finish connecting", "Carry on where you stopped.", "/autotrack"],
    connected: ["Payments connected", "Tap to see the steps again.", "/autotrack?step=4"],
  }[status];
  return <LinkRow href={copy[2]} icon={<Smartphone size={24} />} title={copy[0]} hint={copy[1]} highlight={status !== "connected"} />;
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
