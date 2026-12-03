import { nowMs } from "@/lib/clock";
import type { Metadata } from "next";
import { Suspense } from "react";
import { BillsManager } from "@/components/bills/bills-manager";
import { requireUser } from "@/lib/auth";
import { loadBills, loadExpenses, loadProfile } from "@/lib/data";
import { dayKeyOf } from "@/lib/dates";
import { billsOverview } from "@/lib/recurring";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Bills" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function BillsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<div aria-hidden="true" className="h-40 animate-pulse rounded-2xl bg-surface" />}>
      <Bills searchParams={searchParams} />
    </Suspense>
  );
}

async function Bills({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const user = await requireUser();
  const supabase = await createClient();
  const [{ profile }, bills, expenses] = await Promise.all([loadProfile(supabase, user.id), loadBills(supabase), loadExpenses(supabase)]);
  const today = dayKeyOf(nowMs(), profile.timezone);
  const overview = billsOverview(bills.rows, expenses.rows, profile.timezone, today);

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Bills</h1>
        <p className="mt-1 text-sm text-muted">Bills and subscriptions that repeat. Aturan reminds you on the dashboard before each one is due.</p>
      </header>
      {bills.missing ? (
        <div role="status" className="rounded-2xl border border-dashed border-border p-6 text-center">
          <p className="font-medium">Bills is almost ready</p>
          <p className="mt-1 text-sm text-muted">It needs a one-time database update before it can save anything. Please check back soon.</p>
        </div>
      ) : (
        <>
          {(bills.error || expenses.error) && (
            <p role="alert" className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">Some data could not be loaded. Please refresh.</p>
          )}
          <BillsManager overview={overview} defaultCurrency={profile.default_currency} today={today} startAdding={params.add === "1"} />
        </>
      )}
    </div>
  );
}
