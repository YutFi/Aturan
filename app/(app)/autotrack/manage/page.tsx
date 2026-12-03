import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ManagePanel } from "@/components/autotrack/manage-panel";
import { requireUser } from "@/lib/auth";
import type { SetupRow } from "@/lib/autotrack";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Manage AutoTrack" };

export default function ManageAutoTrackPage() {
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Manage AutoTrack</h1>
        <p className="mt-1 text-sm text-muted">Change your apps or capture methods without starting again.</p>
      </header>
      <Suspense fallback={<div aria-hidden="true" className="skeleton h-96 rounded-2xl" />}>
        <Manage />
      </Suspense>
    </div>
  );
}

async function Manage() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data } = await supabase.from("autotrack_setups").select("*").eq("user_id", user.id).maybeSingle();
  if (!data) redirect("/autotrack");
  return <ManagePanel userId={user.id} initial={data as SetupRow} />;
}
