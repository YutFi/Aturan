import Link from "next/link";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";

async function needsAttention(): Promise<"reconnect" | "failed" | null> {
  try {
    const db = await createClient();
    const [conn, failed] = await Promise.all([
      db.rpc("drive_connection_status"),
      db.from("backup_runs").select("period").eq("status", "failed").limit(1),
    ]);
    const c = (conn.data as Array<{ is_connected: boolean; status: string | null }> | null)?.[0];
    if (!c?.is_connected) return null;
    if (c.status === "reconnect_required") return "reconnect";
    return failed.data && failed.data.length > 0 ? "failed" : null;
  } catch {
    return null;
  }
}

/** A short warning above every page when Drive needs attention. Reads only the signed-in user's own rows. */
export async function DriveNotice() {
  await connection();
  const problem = await needsAttention();
  if (!problem) return null;
  return (
    <div role="alert" className="safe-x border-b border-danger/30 bg-danger/10 py-2 text-sm text-danger">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2">
        <span>
          {problem === "reconnect" ? "Google Drive needs to be reconnected." : "A Google Drive backup failed."} Your records are safe; nothing is deleted without a verified backup.
        </span>
        <Link href="/settings" className="font-semibold underline">Open Settings</Link>
      </div>
    </div>
  );
}
