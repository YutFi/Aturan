"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { processUser } from "@/lib/backup/engine";
import { safeDiagnosis } from "@/lib/backup/diagnose";
import { allowAction } from "@/lib/backup/guards";
import { createDeps } from "@/lib/backup/supabase-store";
import { decryptSecret } from "@/lib/drive/crypto";
import { revokeToken } from "@/lib/drive/google";
import { createAdminClient } from "@/lib/supabase/admin";

export type CheckResult = {
  status: "not_connected" | "done" | "rate_limited" | "error";
  backedUp: number;
  deleted: number;
  problem: string | null;
};

const EMPTY: CheckResult = { status: "error", backedUp: 0, deleted: 0, problem: null };

/**
 * Backs up any finished month that is missing, then cleans up. Runs whenever the app is opened
 * (throttled in the browser and here), because a daily cron may be late or skipped on the free plan.
 * The user id always comes from the verified session, never from the request.
 */
export async function checkBackupsAction(): Promise<CheckResult> {
  const user = await requireUser();
  try {
    const admin = createAdminClient();
    if (!(await allowAction(admin, user.id, "drive-check", 6, 3600))) return { ...EMPTY, status: "rate_limited" };
    const r = await processUser(createDeps(admin), user.id, { maxMonths: 2 });
    revalidatePath("/settings");
    revalidatePath("/archive");
    if (r.status === "not_connected") return { ...EMPTY, status: "not_connected" };
    return { status: "done", backedUp: r.backedUp.length, deleted: r.cleanup?.deleted ?? 0, problem: r.failed[0]?.reason ?? r.cleanup?.skipped ?? null };
  } catch (e) {
    const why = safeDiagnosis(e);
    console.error(`[drive] check failed: ${why}`);
    return { ...EMPTY, problem: `Could not check your backups just now. Nothing was deleted. ${why}` };
  }
}

export type DisconnectState = { status: "idle" | "done" | "error"; message?: string };

/** Disconnects Google Drive. Files already in the user's Drive are left alone; their records stay in Aturan. */
export async function disconnectDriveAction(): Promise<DisconnectState> {
  const user = await requireUser();
  try {
    const admin = createAdminClient();
    const { data } = await admin.rpc("get_google_connection", { p_user_id: user.id });
    const enc = (data as Array<{ refresh_token_enc: string }> | null)?.[0]?.refresh_token_enc;
    if (enc) {
      try {
        await revokeToken(decryptSecret(enc)); // best effort: tells Google to forget the grant
      } catch { /* key rotated or token unreadable: still disconnect locally */ }
    }
    const { error } = await admin.rpc("delete_google_connection", { p_user_id: user.id });
    if (error) throw error;
  } catch (e) {
    console.error(`[drive] disconnect failed: ${e instanceof Error ? e.name : typeof e}`);
    return { status: "error", message: "Could not disconnect. Nothing was changed. Please try again." };
  }
  revalidatePath("/settings");
  revalidatePath("/archive");
  return { status: "done", message: "Google Drive disconnected. Your files in Drive were not touched and your records stay in Aturan." };
}
