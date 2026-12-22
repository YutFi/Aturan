import type { Metadata } from "next";
import { Suspense } from "react";
import { DataTools } from "@/components/settings/data-tools";
import { LearnedCategories } from "@/components/settings/learned-categories";
import { DeleteAccount } from "@/components/settings/delete-account";
import { PasswordForm } from "@/components/settings/password-form";
import { ProfileForm } from "@/components/settings/profile-form";
import { GlassToggle } from "@/components/settings/glass-toggle";
import { ThemeToggle } from "@/components/settings/theme-toggle";
import { Panel } from "@/components/dashboard/panel";
import { DrivePanel } from "@/components/drive/drive-panel";
import { loadDriveOverview } from "@/lib/backup/overview";
import { requireUser } from "@/lib/auth";
import { nowMs } from "@/lib/clock";
import { loadCategoryRules, loadFxStatus, loadProfile } from "@/lib/data";
import { rateStatus } from "@/lib/fx";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage({ searchParams }: PageProps<"/settings">) {
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <Suspense fallback={<div aria-hidden="true" className="h-64 animate-pulse rounded-2xl bg-surface" />}>
        <SettingsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function SettingsContent({ searchParams }: { searchParams: PageProps<"/settings">["searchParams"] }) {
  const user = await requireUser();
  const supabase = await createClient();
  const [{ profile, ok }, overview, params, fx, rules] = await Promise.all([loadProfile(supabase, user.id), loadDriveOverview(supabase), searchParams, loadFxStatus(supabase), loadCategoryRules(supabase)]);
  const flash = typeof params.drive === "string" ? params.drive : undefined;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <Panel title="Account">
          <p className="text-sm text-muted">Signed in as <span className="text-text">{user.email ?? "your account"}</span></p>
          {!ok && <p role="alert" className="mt-2 text-sm text-warning">Your profile could not be loaded. Saving preferences may not work until the database migrations have run.</p>}
        </Panel>
        <Panel title="Preferences">
          <ProfileForm timeZone={profile.timezone} name={user.chosenName ?? ""} />
        </Panel>
        <Panel title="Currency">
          <p className="text-sm text-muted">Aturan shows everything in ringgit (MYR). Money you pay, send or receive in another currency is converted to ringgit when it is saved, and the original amount is kept on the transaction.</p>
          <p className="mt-2 text-sm" data-testid="rate-status">{rateStatus(fx, nowMs()).text}</p>
        </Panel>
        <Panel title="Learned categories"><LearnedCategories rules={rules} /></Panel>
        <Panel title="Appearance"><div className="space-y-4"><ThemeToggle /><GlassToggle /></div></Panel>
        <Panel title="Password"><PasswordForm /></Panel>
      </div>
      <div className="space-y-4">
        <Panel title="Google Drive backup"><DrivePanel overview={overview} timeZone={profile.timezone} flash={flash} /></Panel>
        <Panel title="Your data"><DataTools /></Panel>
        <section className="rounded-2xl border border-danger/40 bg-surface p-4 sm:p-5">
          <h2 className="mb-3 text-base font-semibold text-danger">Delete account</h2>
          <DeleteAccount />
        </section>
      </div>
    </div>
  );
}
