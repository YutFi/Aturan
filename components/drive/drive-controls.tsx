"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { checkBackupsAction, disconnectDriveAction } from "@/app/(app)/settings/drive-actions";

const btn = "press inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface-2 px-4 font-medium disabled:opacity-60";

/** "Back up now" and "Disconnect" for a connected Google Drive. */
export function DriveControls() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false);

  function backUpNow() {
    setMessage(null);
    start(async () => {
      const r = await checkBackupsAction();
      if (r.status === "rate_limited") setMessage({ ok: false, text: "Please wait a few minutes and try again." });
      else if (r.status === "not_connected") setMessage({ ok: false, text: "Google Drive is not connected." });
      else if (r.problem) setMessage({ ok: false, text: `${r.problem} Nothing was deleted.` });
      else setMessage({ ok: true, text: r.backedUp ? `Saved ${r.backedUp} month${r.backedUp === 1 ? "" : "s"} to Drive.` : "All up to date." });
      router.refresh();
    });
  }

  function disconnect() {
    start(async () => {
      const r = await disconnectDriveAction();
      setConfirming(false);
      setMessage({ ok: r.status === "done", text: r.message ?? "" });
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      <button type="button" onClick={backUpNow} disabled={pending} className={btn}>
        <RefreshCw size={18} aria-hidden="true" className={pending ? "animate-spin" : undefined} />
        {pending ? "Working…" : "Back up now"}
      </button>
      {!confirming ? (
        <button type="button" onClick={() => setConfirming(true)} disabled={pending} className="h-12 w-full rounded-xl text-sm text-muted hover:text-text">
          Disconnect Google Drive
        </button>
      ) : (
        <div className="space-y-2 rounded-xl border border-danger/40 p-3">
          <p className="text-sm text-muted">Backups stop until you connect again. Your Drive files and your records stay where they are.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setConfirming(false)} disabled={pending} className={btn}>Cancel</button>
            <button type="button" onClick={disconnect} disabled={pending} className={`${btn} border-danger/40 text-danger`}>Disconnect</button>
          </div>
        </div>
      )}
      {message && <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-good" : "text-danger"}`}>{message.text}</p>}
    </div>
  );
}
