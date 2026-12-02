"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { safeDiagnosis } from "@/lib/backup/diagnose";
import { backupMonth } from "@/lib/backup/engine";
import { allowAction, validPeriod } from "@/lib/backup/guards";
import { MAX_RESTORE_BYTES, parseArchive, planRestore, toInsertRows } from "@/lib/backup/restore";
import { createDeps } from "@/lib/backup/supabase-store";
import { loadExpenses } from "@/lib/data";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type BackupState = { status: "idle" | "ok" | "error"; message?: string };

/** "Generate Monthly Report": backs up one month on demand (any month up to the current one). */
export async function backupMonthAction(_prev: BackupState, formData: FormData): Promise<BackupState> {
  const user = await requireUser();
  try {
    const admin = createAdminClient();
    const deps = createDeps(admin);
    const { timezone } = await deps.store.loadProfile(user.id);
    const period = validPeriod(formData.get("period"), new Date(), timezone);
    if (!period) return { status: "error", message: "Choose a valid month." };
    if (!(await deps.store.hasHealthyConnection(user.id))) return { status: "error", message: "Connect Google Drive in Settings first." };
    if (!(await allowAction(admin, user.id, "drive-backup", 20, 3600))) return { status: "error", message: "Too many requests. Please wait a few minutes." };
    const r = await backupMonth(deps, user.id, period);
    revalidatePath("/archive");
    revalidatePath("/settings");
    if (r.status === "verified") return { status: "ok", message: `Saved ${period} to your Google Drive and checked it (${r.expenseCount} record${r.expenseCount === 1 ? "" : "s"}).` };
    if (r.status === "busy") return { status: "error", message: "A backup for this month is already running. Try again in a minute." };
    return { status: "error", message: `${r.reason} Nothing was deleted.` };
  } catch (e) {
    const why = safeDiagnosis(e);
    console.error(`[archive] backup failed: ${why}`);
    return { status: "error", message: `Could not back up just now. Nothing was deleted. ${why}` };
  }
}

export type RestoreState = {
  status: "idle" | "preview" | "done" | "error";
  message?: string;
  preview?: { period: string; total: number; newCount: number; duplicateCount: number; invalid: number };
};

const CHUNK = 200;

/**
 * Restore from a monthly JSON backup, either read from the user's own Drive or uploaded.
 * Step 1 (intent=preview) shows what would happen. Step 2 (intent=restore) needs the typed word RESTORE.
 * Existing records are never overwritten, and rows are inserted through the signed-in user's own
 * session, so they can only ever be added to that user's account.
 */
export async function restoreAction(_prev: RestoreState, formData: FormData): Promise<RestoreState> {
  const user = await requireUser();
  const intent = formData.get("intent");
  try {
    let text: string;
    const source = formData.get("source");
    if (source === "file") {
      // The browser reads the chosen file and sends its text (a File field would be cleared between steps).
      const sent = formData.get("text");
      if (typeof sent !== "string" || sent.length === 0) return { status: "error", message: "Choose a backup file first." };
      if (sent.length > MAX_RESTORE_BYTES) return { status: "error", message: "This file is too large to restore in one go." };
      text = sent;
    } else {
      const admin = createAdminClient();
      const deps = createDeps(admin);
      const { timezone } = await deps.store.loadProfile(user.id);
      const period = validPeriod(formData.get("period"), new Date(), timezone);
      if (!period) return { status: "error", message: "Choose a month to restore." };
      const run = (await deps.store.listRuns(user.id)).find((r) => r.period === period);
      const jsonFile = run?.files.json;
      if (!jsonFile) return { status: "error", message: "There is no JSON backup for that month yet." };
      if (!(await allowAction(admin, user.id, "drive-restore", 20, 3600))) return { status: "error", message: "Too many requests. Please wait a few minutes." };
      const drive = await deps.openDrive(user.id);
      text = new TextDecoder().decode(await drive.download(jsonFile.id));
    }

    const parsed = parseArchive(text);
    if (!parsed.ok) return { status: "error", message: parsed.error };

    const db = await createClient();
    const times = parsed.records.map((r) => Date.parse(r.transaction_date));
    const pad = 60_000;
    const existing = times.length
      ? await loadExpenses(db, { from: new Date(Math.min(...times) - pad).toISOString(), to: new Date(Math.max(...times) + pad).toISOString() })
      : { entries: [], rows: [], error: false, truncated: false };
    if (existing.error || existing.truncated) return { status: "error", message: "Could not check your current records. Nothing was changed." };
    const plan = planRestore(parsed, existing.entries);
    const preview = {
      period: parsed.period,
      total: plan.total,
      newCount: plan.toInsert.length,
      duplicateCount: plan.duplicateIds + plan.duplicateMatches,
      invalid: plan.invalid,
    };

    if (intent !== "restore") return { status: "preview", preview };

    if (String(formData.get("confirm") ?? "").trim() !== "RESTORE") return { status: "preview", preview, message: "Type RESTORE in capitals to confirm." };
    if (plan.toInsert.length === 0) return { status: "done", preview, message: "Nothing to restore: every record is already in Aturan." };

    const rows = toInsertRows(plan.toInsert);
    let inserted = 0;
    for (let i = 0; i < rows.length; i += CHUNK) {
      // ignoreDuplicates = ON CONFLICT DO NOTHING: an existing record is never overwritten.
      const { data, error } = await db.from("expenses").upsert(rows.slice(i, i + CHUNK), { onConflict: "id", ignoreDuplicates: true }).select("id");
      if (error) {
        console.error("[archive] restore insert failed");
        return { status: "error", message: `Restored ${inserted} record${inserted === 1 ? "" : "s"} before an error stopped it. Nothing was overwritten; you can run the restore again safely.` };
      }
      inserted += data?.length ?? 0;
    }
    revalidatePath("/dashboard");
    revalidatePath("/archive");
    return { status: "done", preview, message: `Restored ${inserted} record${inserted === 1 ? "" : "s"}. They stay in Aturan for 60 days before being archived again.` };
  } catch (e) {
    console.error(`[archive] restore failed: ${e instanceof Error ? e.name : typeof e}`);
    return { status: "error", message: "Could not read the backup. Nothing was changed." };
  }
}
