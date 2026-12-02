import type { Metadata } from "next";
import { Suspense } from "react";
import { DataTools } from "@/components/settings/data-tools";
import { DeleteAccount } from "@/components/settings/delete-account";
import { PasswordForm } from "@/components/settings/password-form";
import { ProfileForm } from "@/components/settings/profile-form";
import { ThemeToggle } from "@/components/settings/theme-toggle";
import { Panel } from "@/components/dashboard/panel";
import { requireUser } from "@/lib/auth";
import { loadProfile } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <Suspense fallback={<div aria-hidden="true" className="h-64 animate-pulse rounded-2xl bg-surface" />}>
        <SettingsContent />
      </Suspense>
    </div>
  );
}

async function SettingsContent() {
  const user = await requireUser();
  const supabase = await createClient();
  const { profile, ok } = await loadProfile(supabase, user.id);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <Panel title="Account">
          <p className="text-sm text-muted">Signed in as <span className="text-text">{user.email ?? "your account"}</span></p>
          {!ok && <p role="alert" className="mt-2 text-sm text-warning">Your profile could not be loaded. Saving preferences may not work until the database migrations have run.</p>}
        </Panel>
        <Panel title="Preferences">
          <ProfileForm currency={profile.default_currency} timeZone={profile.timezone} />
        </Panel>
        <Panel title="Appearance"><ThemeToggle /></Panel>
        <Panel title="Password"><PasswordForm /></Panel>
      </div>
      <div className="space-y-4">
        <Panel title="Your data"><DataTools /></Panel>
        <section className="rounded-2xl border border-danger/40 bg-surface p-4 sm:p-5">
          <h2 className="mb-3 text-base font-semibold text-danger">Delete account</h2>
          <DeleteAccount />
        </section>
      </div>
    </div>
  );
}
