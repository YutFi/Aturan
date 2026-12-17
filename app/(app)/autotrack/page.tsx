import type { Metadata } from "next";
import { Suspense } from "react";
import { AutoTrackWizard } from "@/components/autotrack/wizard";
import { requireUser } from "@/lib/auth";
import { parseStep, type SetupRow } from "@/lib/autotrack";
import { getConnectMode } from "@/lib/shortcut-connect";
import { getShortcutUrl } from "@/lib/shortcut-link";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "AutoTrack setup" };

export default function AutoTrackPage({ searchParams }: PageProps<"/autotrack">) {
  return (
    <Suspense fallback={<div aria-hidden="true" className="skeleton mx-auto h-96 max-w-xl rounded-2xl" />}>
      <Wizard searchParams={searchParams} />
    </Suspense>
  );
}

async function Wizard({ searchParams }: { searchParams: PageProps<"/autotrack">["searchParams"] }) {
  const user = await requireUser();
  const params = await searchParams;
  const { step } = params;
  const supabase = await createClient();
  const [{ data }, secret] = await Promise.all([
    supabase.from("autotrack_setups").select("*").eq("user_id", user.id).maybeSingle(),
    supabase.rpc("webhook_secret_status"),
  ]);
  const hasSecret = Boolean((Array.isArray(secret.data) ? secret.data[0] : null)?.has_secret);
  // ?step= only jumps for someone who already has a setup, so first-timers always start at the welcome screen.
  const startStep = data ? parseStep(step) : null;
  const mode = getConnectMode(params, { shortcutUrl: getShortcutUrl() });
  return <AutoTrackWizard userId={user.id} initial={(data as SetupRow | null) ?? null} startStep={startStep} hasSecret={hasSecret} shortcutUrl={mode.shortcutUrl} connect={mode.connect} />;
}
