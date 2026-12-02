import "server-only";

import type { createAdminClient } from "@/lib/supabase/admin";
import { createDriveClient } from "@/lib/drive/client";
import { decryptSecret } from "@/lib/drive/crypto";
import { GrantRevokedError, getGoogleConfig, refreshAccessToken } from "@/lib/drive/google";
import { safeTimeZone } from "@/lib/dates";
import { StepError } from "@/lib/backup/diagnose";
import { ARCHIVE_COLUMNS, type ArchiveExpense } from "@/lib/backup/report";
import type { BackupStore, CleanupEntry, Candidate, Deps, RunRow } from "@/lib/backup/engine";
import type { BudgetRow } from "@/lib/stats";

type Admin = ReturnType<typeof createAdminClient>;

const PAGE = 1000;

function fail(what: string, error: { message?: string; code?: string } | null): never {
  // Only the operation name and the short error code are kept: database messages can echo row values.
  const code = typeof error?.code === "string" && /^[A-Za-z0-9]{1,10}$/.test(error.code) ? error.code : null;
  console.error(`[backup] ${what} failed`, code ? `(code ${code})` : "");
  throw new StepError(what, code);
}

export function createSupabaseStore(db: Admin): BackupStore {
  return {
    async hasHealthyConnection(userId) {
      const { data, error } = await db.rpc("get_google_connection", { p_user_id: userId });
      if (error) fail("read connection", error);
      const row = (data as Array<{ status: string }> | null)?.[0];
      return row?.status === "connected";
    },

    async setReconnectRequired(userId, reason) {
      const { error } = await db.rpc("set_google_connection_status", { p_user_id: userId, p_status: "reconnect_required", p_error: reason });
      if (error) fail("update connection", error);
    },

    async loadProfile(userId) {
      const { data, error } = await db.from("profiles").select("timezone, default_currency").eq("id", userId).maybeSingle();
      if (error) fail("read profile", error);
      return { timezone: safeTimeZone(data?.timezone), currency: data?.default_currency ?? "MYR" };
    },

    async loadExpenses(userId, fromIso, toIso) {
      const rows: ArchiveExpense[] = [];
      for (let offset = 0; ; offset += PAGE) {
        const { data, error } = await db
          .from("expenses")
          .select(ARCHIVE_COLUMNS)
          .eq("user_id", userId)
          .gte("transaction_date", fromIso)
          .lt("transaction_date", toIso)
          .order("transaction_date")
          .order("id")
          .range(offset, offset + PAGE - 1);
        if (error) fail("read expenses", error);
        rows.push(...(data as unknown as ArchiveExpense[]));
        if (data.length < PAGE) return rows;
      }
    },

    async loadBudgets(userId) {
      const { data, error } = await db.from("budgets").select("id, category, amount, currency, period").eq("user_id", userId);
      if (error) fail("read budgets", error);
      return (data ?? []) as unknown as BudgetRow[];
    },

    async claimRun(userId, period) {
      const { data, error } = await db.rpc("claim_backup_run", { p_user_id: userId, p_period: period });
      if (error) fail("claim backup", error);
      return data === true;
    },

    async finishRun(userId, period, patch) {
      const { error } = await db.from("backup_runs").update(patch as never).eq("user_id", userId).eq("period", period);
      if (error) fail("save backup result", error);
    },

    async listRuns(userId) {
      const { data, error } = await db
        .from("backup_runs")
        .select("period, status, expense_count, files, summary, error, attempts, started_at, finished_at, verified_at")
        .eq("user_id", userId)
        .order("period", { ascending: false });
      if (error) fail("list backups", error);
      return (data ?? []) as unknown as RunRow[];
    },

    async registerArchive(userId, period, items) {
      const { data, error } = await db.rpc("register_verified_archive", { p_user_id: userId, p_period: period, p_items: items });
      if (error) fail("register archive", error);
      return Number(data ?? 0);
    },

    async candidateMonths(userId, timezone, beforeIso) {
      const { data, error } = await db.rpc("backup_candidate_months", { p_user_id: userId, p_timezone: timezone, p_before: beforeIso });
      if (error) fail("find months to back up", error);
      return (data ?? []) as Candidate[];
    },

    async purge(userId, dryRun) {
      const { data, error } = await db.rpc("purge_archived_expenses", { p_user_id: userId, p_dry_run: dryRun });
      if (error) fail("cleanup", error);
      return ((data ?? []) as Array<{ period: string; affected: number }>).map((r) => ({ period: r.period, affected: r.affected }));
    },

    async logCleanup(userId, e: CleanupEntry) {
      const { error } = await db.from("cleanup_log").insert({ user_id: userId, ...e });
      if (error) fail("write cleanup log", error);
    },
  };
}

/** Real dependencies: the admin database client and Google. Tokens exist only in memory. */
export function createDeps(db: Admin): Deps {
  const store = createSupabaseStore(db);
  return {
    store,
    now: () => new Date(),
    async openDrive(userId) {
      const cfg = getGoogleConfig();
      if (!cfg) throw new Error("Google Drive is not configured on the server.");
      const { data, error } = await db.rpc("get_google_connection", { p_user_id: userId });
      if (error) fail("read connection", error);
      const row = (data as Array<{ refresh_token_enc: string; status: string }> | null)?.[0];
      if (!row || row.status !== "connected") throw new GrantRevokedError("Google Drive is not connected.");
      const accessToken = await refreshAccessToken(cfg, decryptSecret(row.refresh_token_enc));
      return createDriveClient(accessToken);
    },
  };
}
