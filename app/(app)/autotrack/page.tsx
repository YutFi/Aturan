import type { Metadata } from "next";
import { Suspense } from "react";
import { AutoTrackWizard } from "@/components/autotrack/wizard";
import { requireUser } from "@/lib/auth";
import type { SetupRow } from "@/lib/autotrack";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "AutoTrack setup" };

export default function AutoTrackPage() {
  return (
    <Suspense fallback={<div aria-hidden="true" className="skeleton mx-auto h-96 max-w-xl rounded-2xl" />}>
      <Wizard />
    </Suspense>
  );
}

async function Wizard() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data } = await supabase.from("autotrack_setups").select("*").eq("user_id", user.id).maybeSingle();
  return <AutoTrackWizard userId={user.id} initial={(data as SetupRow | null) ?? null} />;
}
