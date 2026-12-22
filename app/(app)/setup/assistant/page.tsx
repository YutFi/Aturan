import type { Metadata } from "next";
import { Suspense } from "react";
import { Notice } from "@/components/ui/notice";
import { SetupAssistant } from "@/components/setup/assistant/setup-assistant";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Help me finish setup" };

export default function SetupAssistantPage() {
  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Help me finish setup</h1>
        <p className="mt-1 text-sm text-muted">Shows the one next step and answers common questions.</p>
      </header>
      <Suspense fallback={<div aria-hidden="true" className="skeleton h-64 rounded-2xl" />}>
        <Assistant />
      </Suspense>
    </div>
  );
}

type KeyStatus = { has_secret: boolean; last_used_at: string | null };
type Stats = { captured_count: number | string };

async function Assistant() {
  const user = await requireUser();
  const supabase = await createClient();
  const [secret, stats] = await Promise.all([supabase.rpc("webhook_secret_status"), supabase.rpc("autotrack_stats")]);
  const key = (Array.isArray(secret.data) ? secret.data[0] : null) as KeyStatus | null;
  const row = (Array.isArray(stats.data) ? stats.data[0] : stats.data) as Stats | null;
  return (
    <>
    {(secret.error || stats.error) && <Notice tone="error">Could not check your setup just now. Please try again in a moment.</Notice>}
    <SetupAssistant
      userId={user.id}
      hasKey={Boolean(key?.has_secret)}
      keyUsed={Boolean(key?.last_used_at)}
      capturedCount={Number(row?.captured_count ?? 0) || 0}
    />
    </>
  );
}
