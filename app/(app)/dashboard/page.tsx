import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <Suspense fallback={<WelcomeSkeleton />}>
        <Welcome />
      </Suspense>
      <section className="grid gap-3 sm:grid-cols-3" aria-label="Summary">
        {["Today's spend", "This month", "Top category"].map((label) => (
          <div key={label} className="rounded-2xl border border-border bg-surface p-4">
            <div className="text-xs text-muted">{label}</div>
            <div className="mt-2 text-2xl font-semibold text-muted/60">—</div>
          </div>
        ))}
      </section>
      <p className="rounded-2xl border border-dashed border-border p-4 text-sm text-muted">
        The foundation is in place: sign-in, your private profile and secure database tables.
        Expense tracking, charts and budgets arrive in the next phases.
      </p>
    </div>
  );
}

async function Welcome() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("default_currency, timezone")
    .eq("id", user.id)
    .maybeSingle();

  return (
    <section>
      <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
      <p className="mt-1 text-sm text-muted">
        Signed in as <span className="text-text">{user.email ?? "your account"}</span>
        {profile && (
          <> · {profile.default_currency} · {profile.timezone}</>
        )}
      </p>
      {(error || !profile) && (
        <p role="alert" className="mt-3 text-sm text-warning">
          Your profile could not be loaded. If you just set up the database, make sure the migration has run.
        </p>
      )}
    </section>
  );
}

function WelcomeSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-2">
      <div className="h-8 w-40 animate-pulse rounded-lg bg-surface-2" />
      <div className="h-4 w-64 animate-pulse rounded bg-surface-2" />
    </div>
  );
}
