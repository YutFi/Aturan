import "server-only";

import { getGoogleConfig } from "@/lib/drive/google";
import { driveStatusLabel, type DriveLabel } from "@/lib/backup/status";
import type { RunRow } from "@/lib/backup/engine";
import type { createClient } from "@/lib/supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;

export type CleanupLogRow = {
  id: string;
  period: string;
  archived_count: number;
  backup_status: string;
  deleted_count: number;
  status: "deleted" | "skipped" | "failed" | "dry_run";
  detail: string | null;
  created_at: string;
};

export type DriveOverview = {
  configured: boolean;
  connected: boolean;
  connectionStatus: string | null;
  email: string | null;
  connectedAt: string | null;
  connectionError: string | null;
  runs: RunRow[];
  label: DriveLabel;
  lastBackupAt: string | null;
  archivedMonths: number;
  awaitingArchive: number;
  totalRecords: number;
  failures: Array<{ period: string; error: string | null }>;
  log: CleanupLogRow[];
};

export function driveConfigured(): boolean {
  return Boolean(getGoogleConfig() && process.env.TOKEN_ENCRYPTION_KEY);
}

/** Everything the Drive dashboard shows, read with the signed-in user's own session (so RLS applies). */
export async function loadDriveOverview(db: Db): Promise<DriveOverview> {
  const [conn, runs, summary, log] = await Promise.all([
    db.rpc("drive_connection_status"),
    db
      .from("backup_runs")
      .select("period, status, expense_count, files, summary, error, attempts, started_at, finished_at, verified_at")
      .order("period", { ascending: false }),
    db.rpc("retention_summary"),
    db.from("cleanup_log").select("id, period, archived_count, backup_status, deleted_count, status, detail, created_at").order("created_at", { ascending: false }).limit(10),
  ]);
  const c = (conn.data as Array<{ is_connected: boolean; status: string | null; google_email: string | null; connected_at: string | null; last_error: string | null }> | null)?.[0];
  const s = (summary.data as Array<{ total_count: number; old_count: number; old_archived_count: number; archived_months: number }> | null)?.[0];
  const runRows = ((runs.data ?? []) as unknown as RunRow[]);
  const configured = driveConfigured();
  const awaitingArchive = Math.max(0, (s?.old_count ?? 0) - (s?.old_archived_count ?? 0));
  const verified = runRows.filter((r) => r.verified_at).map((r) => r.verified_at as string).sort();
  return {
    configured,
    connected: c?.is_connected ?? false,
    connectionStatus: c?.status ?? null,
    email: c?.google_email ?? null,
    connectedAt: c?.connected_at ?? null,
    connectionError: c?.last_error ?? null,
    runs: runRows,
    label: driveStatusLabel({ configured, connected: c?.is_connected ?? false, connectionStatus: c?.status ?? null, runs: runRows, awaitingArchive }),
    lastBackupAt: verified.at(-1) ?? null,
    archivedMonths: s?.archived_months ?? 0,
    awaitingArchive,
    totalRecords: s?.total_count ?? 0,
    failures: runRows.filter((r) => r.status === "failed").map((r) => ({ period: r.period, error: r.error })),
    log: ((log.data ?? []) as CleanupLogRow[]),
  };
}
