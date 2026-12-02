/**
 * Monthly backup and verified retention.
 *
 * The rule this file exists to enforce (spec section 21): an expense is never deleted unless a
 * copy of that exact version was uploaded to the user's Google Drive AND read back and checked.
 *
 *   1. read the month's expenses from the database
 *   2. build PDF + CSV + JSON and upload them (updating the same files if they already exist)
 *   3. verify: Drive's checksum and size match what we sent, then download the JSON again and
 *      confirm it holds exactly the expected records
 *   4. only then mark the month "verified" and register each record as archived
 *   5. cleanup asks the database to delete old rows; the database refuses any row without a
 *      verified archive entry, so a bug here cannot delete unarchived data.
 *
 * Everything outside this module (database, Google) is passed in, so the failure paths are tested
 * with fakes: disconnected, revoked, upload failed, quota exceeded, unverifiable.
 */
import { createHash } from "node:crypto";
import { DriveError, type DriveApi, type DriveFile } from "@/lib/drive/client";
import { GrantRevokedError } from "@/lib/drive/google";
import {
  addMonths, currentYearMonth, monthKey, monthKeyOf, monthRangeIso, type YearMonth,
} from "@/lib/dates";
import { StepError, safeDiagnosis } from "@/lib/backup/diagnose";
import { buildPdf, buildReportBundle } from "@/lib/backup/bundle";
import { ARCHIVE_FORMAT, fileNamesFor, folderPathFor, parsePeriod, summarise, type ArchiveExpense, type PreviousTotals } from "@/lib/backup/report";
import type { BudgetRow } from "@/lib/stats";

export type RunStatus = "running" | "verified" | "failed";

export type RunFile = { id: string; name: string; md5: string; bytes: number; link: string | null };
export type RunRow = {
  period: string;
  status: RunStatus;
  expense_count: number;
  files: Partial<Record<"pdf" | "csv" | "json", RunFile>>;
  summary: Record<string, number>;
  error: string | null;
  attempts: number;
  started_at: string;
  finished_at: string | null;
  verified_at: string | null;
};

export type Candidate = { period: string; expense_count: number; unarchived_old: number };

export type CleanupEntry = {
  period: string;
  archived_count: number;
  backup_status: string;
  backup_verified_at: string | null;
  deleted_count: number;
  status: "deleted" | "skipped" | "failed" | "dry_run";
  detail: string | null;
};

export interface BackupStore {
  hasHealthyConnection(userId: string): Promise<boolean>;
  setReconnectRequired(userId: string, reason: string): Promise<void>;
  loadProfile(userId: string): Promise<{ timezone: string; currency: string }>;
  loadExpenses(userId: string, fromIso: string, toIso: string): Promise<ArchiveExpense[]>;
  loadBudgets(userId: string): Promise<BudgetRow[]>;
  claimRun(userId: string, period: string): Promise<boolean>;
  finishRun(userId: string, period: string, patch: Partial<Omit<RunRow, "period" | "attempts" | "started_at">>): Promise<void>;
  listRuns(userId: string): Promise<RunRow[]>;
  registerArchive(userId: string, period: string, items: Array<{ id: string; updated_at: string }>): Promise<number>;
  candidateMonths(userId: string, timezone: string, beforeIso: string): Promise<Candidate[]>;
  purge(userId: string, dryRun: boolean): Promise<Array<{ period: string; affected: number }>>;
  logCleanup(userId: string, entry: CleanupEntry): Promise<void>;
}

export type Deps = {
  store: BackupStore;
  /** Opens Drive for this user. Throws GrantRevokedError when Google no longer honours the grant. */
  openDrive(userId: string): Promise<DriveApi>;
  now(): Date;
};

export class VerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VerificationError";
  }
}

export type MonthResult =
  | { period: string; status: "verified"; expenseCount: number }
  | { period: string; status: "busy" }
  | { period: string; status: "failed"; reason: string; stop: boolean };

const md5 = (b: Uint8Array) => createHash("md5").update(b).digest("hex");
const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

/** Message safe to show to the user and store. Never contains tokens or transaction data. */
export function describeFailure(e: unknown): { reason: string; stop: boolean } {
  if (e instanceof GrantRevokedError) return { reason: "Google access was revoked or expired. Please reconnect Google Drive.", stop: true };
  if (e instanceof DriveError) {
    if (e.isQuota) return { reason: "Your Google Drive storage is full. Free some space, then it will retry.", stop: true };
    if (e.isAuth) return { reason: "Google rejected the connection. Please reconnect Google Drive.", stop: true };
    return { reason: e.message, stop: false };
  }
  if (e instanceof VerificationError) return { reason: e.message, stop: false };
  if (e instanceof StepError) return { reason: `Backup could not finish. ${safeDiagnosis(e)} It will retry.`, stop: false };
  return { reason: "Something unexpected went wrong while backing up. It will retry.", stop: false };
}

function checkUploaded(kind: string, local: Uint8Array, remote: DriveFile | null) {
  if (!remote) throw new VerificationError(`The ${kind} file could not be found in Google Drive after uploading.`);
  if (remote.md5Checksum !== md5(local)) throw new VerificationError(`The ${kind} file in Google Drive does not match what was sent.`);
  if (remote.size !== undefined && Number(remote.size) !== local.length) throw new VerificationError(`The ${kind} file in Google Drive has the wrong size.`);
}

function verifyArchiveContent(downloaded: Uint8Array, local: Uint8Array, expected: ArchiveExpense[], period: string) {
  if (sha256(downloaded) !== sha256(local)) throw new VerificationError("The JSON backup read back from Google Drive differs from what was sent.");
  let parsed: { format?: unknown; period?: unknown; expense_count?: unknown; expenses?: unknown };
  try {
    parsed = JSON.parse(new TextDecoder().decode(downloaded));
  } catch {
    throw new VerificationError("The JSON backup in Google Drive could not be read.");
  }
  if (parsed.format !== ARCHIVE_FORMAT || parsed.period !== period || !Array.isArray(parsed.expenses)) {
    throw new VerificationError("The JSON backup in Google Drive has an unexpected structure.");
  }
  const items = parsed.expenses as Array<{ id?: unknown; updated_at?: unknown }>;
  if (parsed.expense_count !== expected.length || items.length !== expected.length) {
    throw new VerificationError("The JSON backup in Google Drive does not contain every record.");
  }
  const seen = new Map(items.map((i) => [String(i.id), String(i.updated_at)]));
  for (const e of expected) {
    if (seen.get(e.id) !== e.updated_at) throw new VerificationError("The JSON backup in Google Drive is missing or has an outdated record.");
  }
  return items.map((i) => ({ id: String(i.id), updated_at: String(i.updated_at) }));
}

/** Previous months' totals, preferring what earlier verified backups recorded. */
async function previousTotals(deps: Deps, userId: string, ym: YearMonth, timezone: string, runs: RunRow[]): Promise<PreviousTotals> {
  const out: PreviousTotals = {};
  const from = addMonths(ym, -3);
  const live = await deps.store.loadExpenses(userId, monthRangeIso(from, timezone).from, monthRangeIso(ym, timezone).from);
  const byMonth = new Map<string, ArchiveExpense[]>();
  for (const e of live) {
    const key = monthKeyOf(e.transaction_date, timezone);
    byMonth.set(key, [...(byMonth.get(key) ?? []), e]);
  }
  for (const [key, rows] of byMonth) out[key] = summarise(rows);
  for (const r of runs) if (r.status === "verified" && r.period < monthKey(ym)) out[r.period] = r.summary;
  return out;
}

/**
 * Backs up one month. Safe to call repeatedly: it updates the same Drive files and the same
 * database row, and a second overlapping call returns "busy" instead of racing.
 */
export async function backupMonth(deps: Deps, userId: string, period: string): Promise<MonthResult> {
  const ym = parsePeriod(period);
  if (!ym) return { period, status: "failed", reason: "Invalid month.", stop: false };
  if (!(await deps.store.claimRun(userId, period))) return { period, status: "busy" };

  try {
    const drive = await deps.openDrive(userId);
    const { timezone, currency } = await deps.store.loadProfile(userId);
    const range = monthRangeIso(ym, timezone);
    const [expenses, budgets, runs] = await Promise.all([
      deps.store.loadExpenses(userId, range.from, range.to),
      deps.store.loadBudgets(userId),
      deps.store.listRuns(userId),
    ]);
    const previous = await previousTotals(deps, userId, ym, timezone, runs);
    const generatedAt = deps.now().toISOString();

    const bundle = buildReportBundle({ ym, timezone, expenses, budgets, previous, generatedAt, preferredCurrency: currency });
    const pdf = buildPdf(bundle.report);
    const names = fileNamesFor(period);

    const folderId = await drive.ensureFolderPath(folderPathFor(ym));
    const jsonFile = await drive.upsertFile({ folderId, name: names.json, mimeType: "application/json", data: bundle.jsonBytes });
    const csvFile = await drive.upsertFile({ folderId, name: names.csv, mimeType: "text/csv", data: bundle.csvBytes });
    const pdfFile = await drive.upsertFile({ folderId, name: names.pdf, mimeType: "application/pdf", data: pdf });

    // Verify everything before trusting it.
    checkUploaded("JSON", bundle.jsonBytes, await drive.getFile(jsonFile.id));
    checkUploaded("CSV", bundle.csvBytes, await drive.getFile(csvFile.id));
    checkUploaded("PDF", pdf, await drive.getFile(pdfFile.id));
    const archived = verifyArchiveContent(await drive.download(jsonFile.id), bundle.jsonBytes, expenses, period);

    const file = (f: DriveFile, name: string, data: Uint8Array): RunFile => ({ id: f.id, name, md5: md5(data), bytes: data.length, link: f.webViewLink ?? null });
    await deps.store.finishRun(userId, period, {
      status: "verified",
      expense_count: expenses.length,
      files: { json: file(jsonFile, names.json, bundle.jsonBytes), csv: file(csvFile, names.csv, bundle.csvBytes), pdf: file(pdfFile, names.pdf, pdf) },
      summary: summarise(expenses),
      error: null,
      finished_at: deps.now().toISOString(),
      verified_at: deps.now().toISOString(),
    });
    await deps.store.registerArchive(userId, period, archived);
    return { period, status: "verified", expenseCount: expenses.length };
  } catch (e) {
    const { reason, stop } = describeFailure(e);
    if (e instanceof GrantRevokedError || (e instanceof DriveError && e.isAuth)) {
      await deps.store.setReconnectRequired(userId, reason).catch(() => undefined);
    }
    await deps.store
      .finishRun(userId, period, { status: "failed", error: reason, finished_at: deps.now().toISOString() })
      .catch(() => undefined);
    return { period, status: "failed", reason, stop };
  }
}

export type CleanupSummary = { deleted: number; periods: Array<{ period: string; deleted: number }>; skipped: string | null };

/** A backup verified this recently was just read back from Drive, so it is not checked again. */
const RECHECK_AFTER_MS = 10 * 60 * 1000;

/**
 * Asks the database to delete records older than 60 days that have a verified archive entry.
 *
 * Before anything is deleted, each month that is about to lose records is checked once more:
 * its JSON backup must still exist in Drive (not deleted or trashed by the user) with the same
 * checksum. If not, that month is marked failed and nothing from it is deleted. The database
 * enforces the "verified archive only" rule itself; this function adds the Drive re-check and logging.
 */
export async function runCleanup(deps: Deps, userId: string): Promise<CleanupSummary> {
  const { store } = deps;
  const skip = async (message: string, period = "all", status: CleanupEntry["status"] = "skipped") => {
    await store.logCleanup(userId, {
      period, archived_count: 0, backup_status: "unverified", backup_verified_at: null,
      deleted_count: 0, status, detail: message.slice(0, 500),
    }).catch(() => undefined);
  };

  if (!(await store.hasHealthyConnection(userId))) {
    return { deleted: 0, periods: [], skipped: "Google Drive is not connected, so nothing was deleted." };
  }

  let pending: Array<{ period: string; affected: number }>;
  try {
    pending = await store.purge(userId, true);
  } catch {
    await skip("Cleanup could not check what is ready; nothing was deleted. It will retry.", "all", "failed");
    return { deleted: 0, periods: [], skipped: "Cleanup could not run and will retry." };
  }
  if (pending.length === 0) return { deleted: 0, periods: [], skipped: null };

  // Re-check the Drive copy of every month that is about to lose records.
  const runs = new Map((await store.listRuns(userId)).map((r) => [r.period, r]));
  const stale = pending.filter((p) => {
    const r = runs.get(p.period);
    return !r?.verified_at || deps.now().getTime() - new Date(r.verified_at).getTime() > RECHECK_AFTER_MS;
  });
  if (stale.length > 0) {
    let drive: DriveApi;
    try {
      drive = await deps.openDrive(userId);
    } catch (e) {
      const { reason } = describeFailure(e);
      if (e instanceof GrantRevokedError) await store.setReconnectRequired(userId, reason).catch(() => undefined);
      await skip(`Kept all records: ${reason}`);
      return { deleted: 0, periods: [], skipped: reason };
    }
    for (const p of stale) {
      const run = runs.get(p.period);
      let problem: string | null = null;
      try {
        const remote = run?.files.json ? await drive.getFile(run.files.json.id) : null;
        if (!remote) problem = "The JSON backup is no longer in Google Drive.";
        else if (remote.md5Checksum !== run?.files.json?.md5) problem = "The JSON backup in Google Drive has changed.";
      } catch (e) {
        problem = describeFailure(e).reason;
      }
      if (problem) {
        // Marking the month failed makes the database refuse to delete anything from it.
        await store.finishRun(userId, p.period, { status: "failed", error: problem, finished_at: deps.now().toISOString() }).catch(() => undefined);
        await skip(`Kept all records for ${p.period}: ${problem}`, p.period);
      }
    }
  }

  let result: Array<{ period: string; affected: number }>;
  try {
    result = await store.purge(userId, false);
  } catch {
    await skip("Cleanup failed; nothing was confirmed deleted. It will retry.", "all", "failed");
    return { deleted: 0, periods: [], skipped: "Cleanup failed and will retry." };
  }
  for (const r of result) {
    const run = runs.get(r.period);
    await store.logCleanup(userId, {
      period: r.period,
      archived_count: run?.expense_count ?? 0,
      backup_status: run?.status ?? "unknown",
      backup_verified_at: run?.verified_at ?? null,
      deleted_count: r.affected,
      status: "deleted",
      detail: null,
    });
  }
  return { deleted: result.reduce((s, r) => s + r.affected, 0), periods: result.map((r) => ({ period: r.period, deleted: r.affected })), skipped: null };
}

export type UserRunSummary = {
  status: "not_connected" | "done";
  backedUp: string[];
  failed: Array<{ period: string; reason: string }>;
  cleanup: CleanupSummary | null;
};

/** Start of the current month in the user's time zone: only earlier (finished) months are backed up automatically. */
export function currentMonthStartIso(now: Date, timezone: string): string {
  return monthRangeIso(currentYearMonth(now, timezone), timezone).from;
}

/**
 * Everything the scheduled job and the on-open check do for one user: back up the months that
 * are missing or have unarchived old records, then clean up. Never deletes after a failure of
 * the month in question (the database only deletes what is verified).
 */
export async function processUser(deps: Deps, userId: string, opts: { maxMonths?: number } = {}): Promise<UserRunSummary> {
  if (!(await deps.store.hasHealthyConnection(userId))) {
    return { status: "not_connected", backedUp: [], failed: [], cleanup: null };
  }
  const { timezone } = await deps.store.loadProfile(userId);
  const [candidates, runs] = await Promise.all([
    deps.store.candidateMonths(userId, timezone, currentMonthStartIso(deps.now(), timezone)),
    deps.store.listRuns(userId),
  ]);
  const byPeriod = new Map(runs.map((r) => [r.period, r]));
  const todo = candidates
    .filter((c) => byPeriod.get(c.period)?.status !== "verified" || c.unarchived_old > 0)
    .map((c) => c.period)
    .sort()
    .slice(0, opts.maxMonths ?? 3);

  const backedUp: string[] = [];
  const failed: Array<{ period: string; reason: string }> = [];
  for (const period of todo) {
    const r = await backupMonth(deps, userId, period);
    if (r.status === "verified") backedUp.push(period);
    if (r.status === "failed") {
      failed.push({ period, reason: r.reason });
      await deps.store.logCleanup(userId, {
        period, archived_count: 0, backup_status: "failed", backup_verified_at: null,
        deleted_count: 0, status: "skipped", detail: `Kept all records: ${r.reason}`.slice(0, 500),
      }).catch(() => undefined);
      if (r.stop) break;
    }
  }
  const cleanup = await runCleanup(deps, userId);
  return { status: "done", backedUp, failed, cleanup };
}
