import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArchiveMonth, type MonthRow } from "@/components/drive/archive-month";
import { RestorePanel } from "@/components/drive/restore-panel";
import { StatusBadge } from "@/components/drive/status-badge";
import { Panel } from "@/components/dashboard/panel";
import { Notice } from "@/components/ui/notice";
import { requireUser } from "@/lib/auth";
import { createSupabaseStore } from "@/lib/backup/supabase-store";
import { loadDriveOverview } from "@/lib/backup/overview";
import { currentMonthStartIso } from "@/lib/backup/engine";
import { formatDateTime, periodLabel } from "@/lib/backup/status";
import { nowMs } from "@/lib/clock";
import { loadProfile } from "@/lib/data";
import { currentYearMonth, monthKey } from "@/lib/dates";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Monthly Archive" };

export default function ArchivePage() {
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Monthly Archive</h1>
        <p className="mt-1 text-sm text-muted">Your reports and backups in your own Google Drive, in the “Aturan Archive” folder.</p>
      </header>
      <Suspense fallback={<div aria-hidden="true" className="h-64 animate-pulse rounded-2xl bg-surface" />}>
        <Archive />
      </Suspense>
    </div>
  );
}

async function Archive() {
  const user = await requireUser();
  const supabase = await createClient();
  const { profile } = await loadProfile(supabase, user.id);
  const overview = await loadDriveOverview(supabase);

  if (!overview.configured || !overview.connected) {
    return (
      <Notice tone="info">
        Google Drive is not connected yet. <Link href="/settings" className="font-semibold underline">Connect it in Settings</Link> to start saving monthly reports.
      </Notice>
    );
  }

  // Months that have records but no verified backup. Needs the server-side database client.
  let missing: string[] = [];
  try {
    const store = createSupabaseStore(createAdminClient());
    const candidates = await store.candidateMonths(user.id, profile.timezone, currentMonthStartIso(new Date(nowMs()), profile.timezone));
    missing = candidates.map((c) => c.period);
  } catch {
    missing = [];
  }

  const now = new Date(nowMs());
  const current = monthKey(currentYearMonth(now, profile.timezone));
  const byPeriod = new Map(overview.runs.map((r) => [r.period, r]));
  const periods = [...new Set([current, ...overview.runs.map((r) => r.period), ...missing])].sort().reverse();

  const rows: MonthRow[] = periods.map((period) => {
    const run = byPeriod.get(period);
    const state: MonthRow["state"] = run ? run.status : period === current ? "current" : "missing";
    return {
      period,
      label: periodLabel(period),
      state,
      count: run && run.status === "verified" ? run.expense_count : null,
      verifiedAt: run?.verified_at ? formatDateTime(run.verified_at, profile.timezone) : null,
      error: run?.error ?? null,
      files: run && run.status === "verified"
        ? (["pdf", "csv", "json"] as const).map((k) => ({ kind: k.toUpperCase() as "PDF" | "CSV" | "JSON", link: run.files[k]?.link ?? null }))
        : [],
      canGenerate: true,
    };
  });

  const restoreOptions = overview.runs.filter((r) => r.files.json).map((r) => ({ period: r.period, label: periodLabel(r.period) }));
  const missingCount = rows.filter((r) => r.state === "missing").length;

  return (
    <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
      <div className="space-y-3">
        {missingCount > 0 && <Notice tone="info">{missingCount} month{missingCount === 1 ? " is" : "s are"} not backed up yet. They are picked up automatically, or you can generate them now.</Notice>}
        <ul className="space-y-3">
          {rows.map((row) => <ArchiveMonth key={row.period} row={row} />)}
        </ul>
      </div>
      <div className="space-y-4">
        <Panel title="Restore from a backup"><RestorePanel options={restoreOptions} /></Panel>
        <Panel title="Cleanup log">
          {overview.log.length === 0 ? (
            <p className="text-sm text-muted">Nothing has been cleaned up yet.</p>
          ) : (
            <ul className="space-y-2.5 text-sm">
              {overview.log.map((l) => (
                <li key={l.id} className="space-y-0.5 border-b border-border/60 pb-2 last:border-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{l.period === "all" ? "All months" : periodLabel(l.period)}</span>
                    <StatusBadge label={l.status === "deleted" ? "Cleaned up" : l.status === "skipped" ? "Kept all records" : l.status === "dry_run" ? "Preview" : "Failed, kept records"} />
                  </div>
                  <p className="text-muted">
                    {l.status === "deleted" ? `${l.deleted_count} of ${l.archived_count} archived records removed after a verified backup.` : l.detail}
                  </p>
                  <p className="text-xs text-muted">{formatDateTime(l.created_at, profile.timezone)}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
