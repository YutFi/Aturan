import type { Metadata } from "next";
import { Suspense } from "react";
import { AutoTrackWizard } from "@/components/autotrack/wizard";
import { requireUser } from "@/lib/auth";
import { parseStep, type SetupRow } from "@/lib/autotrack";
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
  const { step } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("autotrack_setups").select("*").eq("user_id", user.id).maybeSingle();
  // ?step= only jumps for someone who already has a setup, so first-timers always start at the welcome screen.
  const startStep = data ? parseStep(step) : null;
  return <AutoTrackWizard userId={user.id} initial={(data as SetupRow | null) ?? null} startStep={startStep} />;
}
