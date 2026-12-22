import { nowMs } from "@/lib/clock";
import type { Metadata } from "next";
import { Suspense } from "react";
import { TaxEstimator } from "@/components/tax/tax-estimator";
import { requireUser } from "@/lib/auth";
import { loadProfile, loadTaxProfiles } from "@/lib/data";
import { dayKeyOf } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Income tax" };

export default function TaxPage() {
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Income tax</h1>
        <p className="mt-1 text-sm text-muted">Estimate what you will owe LHDN, and get a reminder before you need to file.</p>
      </header>
      <Suspense fallback={<div aria-hidden="true" className="h-64 animate-pulse rounded-2xl bg-surface" />}>
        <Estimator />
      </Suspense>
    </div>
  );
}

async function Estimator() {
  const user = await requireUser();
  const supabase = await createClient();
  const [{ profile }, taxProfiles] = await Promise.all([loadProfile(supabase, user.id), loadTaxProfiles(supabase)]);
  return (
    <>
      {taxProfiles.error && (
        <p role="alert" className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">Your saved tax figures could not be loaded. Please refresh.</p>
      )}
      <TaxEstimator saved={taxProfiles.rows} canSave={!taxProfiles.missing} today={dayKeyOf(nowMs(), profile.timezone)} />
    </>
  );
}
