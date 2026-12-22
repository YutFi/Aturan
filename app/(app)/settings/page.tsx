import type { Metadata } from "next";
import { Suspense } from "react";
import { Smartphone } from "lucide-react";
import { DataTools } from "@/components/settings/data-tools";
import { LearnedCategories } from "@/components/settings/learned-categories";
import { DeleteAccount } from "@/components/settings/delete-account";
import { PasswordForm } from "@/components/settings/password-form";
import { ProfileForm } from "@/components/settings/profile-form";
import { GlassToggle } from "@/components/settings/glass-toggle";
import { ThemeToggle } from "@/components/settings/theme-toggle";
import { Panel } from "@/components/dashboard/panel";
import { DrivePanel } from "@/components/drive/drive-panel";
import { Fold } from "@/components/ui/fold";
import { LinkRow } from "@/components/ui/link-row";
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
    <div className="space-y-4">
      <LinkRow href="/setup" icon={<Smartphone size={24} />} title="Set up your phone" hint="Add payments automatically." />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Panel title="You">
            <p className="mb-4 text-sm text-muted">Signed in as <span className="text-text">{user.email ?? "your account"}</span></p>
            {!ok && <p role="alert" className="mb-4 text-sm text-warning">Your details could not be loaded, so saving may not work yet.</p>}
            <ProfileForm timeZone={profile.timezone} name={user.chosenName ?? ""} />
          </Panel>
          <Panel title="Look">
            <div className="space-y-4"><ThemeToggle /><GlassToggle /></div>
          </Panel>
          <Panel title="Learned categories"><LearnedCategories rules={rules} /></Panel>
          <Panel title="Money">
            <p className="text-sm text-muted">Everything is shown in ringgit (RM). Other currencies are changed to ringgit for you.</p>
            <p className="mt-2 text-xs text-muted" data-testid="rate-status">{rateStatus(fx, nowMs()).text}</p>
          </Panel>
        </div>
        <div className="space-y-4">
          <Panel title="Google Drive backup"><DrivePanel overview={overview} timeZone={profile.timezone} flash={flash} /></Panel>
          <Panel title="Account">
            <div>
              <Fold title="Change password"><PasswordForm /></Fold>
              <Fold title="Your data" hint="Download or clear your expenses"><DataTools /></Fold>
              <Fold title="Delete my account" danger><DeleteAccount /></Fold>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
