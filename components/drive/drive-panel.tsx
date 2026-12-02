import Link from "next/link";
import { Notice } from "@/components/ui/notice";
import { DriveControls } from "@/components/drive/drive-controls";
import { StatusBadge } from "@/components/drive/status-badge";
import type { DriveOverview } from "@/lib/backup/overview";
import { formatDateTime, nextBackupDue, periodLabel } from "@/lib/backup/status";
import { nowMs } from "@/lib/clock";

const FLASH: Record<string, { tone: "success" | "error" | "info"; text: string }> = {
  connected: { tone: "success", text: "Google Drive connected. Your first backup runs the next time Aturan checks (or press the button below)." },
  denied: { tone: "info", text: "Google Drive was not connected because the request was cancelled. Nothing was changed." },
  scope: { tone: "error", text: "Google Drive was not connected because the Drive permission was not ticked. Try again and keep every box ticked." },
  failed: { tone: "error", text: "Could not connect Google Drive. Please try again." },
  not_configured: { tone: "error", text: "Google Drive is not set up on this server yet." },
};

const linkBtn = "inline-flex h-12 w-full items-center justify-center rounded-xl bg-accent px-5 font-semibold text-accent-ink hover:bg-accent-strong";

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border/60 py-2 text-sm last:border-0">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

export function DrivePanel({ overview: o, timeZone, flash }: { overview: DriveOverview; timeZone: string; flash?: string }) {
  const due = nextBackupDue(new Date(nowMs()), timeZone);
  const notice = flash ? FLASH[flash] : undefined;

  return (
    <div className="space-y-4">
      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-muted">Status</span>
        <StatusBadge label={o.label} />
      </div>

      {!o.configured && (
        <Notice tone="info">Google Drive backup is not set up on this server yet. The person running Aturan needs to add the Google settings (see docs/GOOGLE_DRIVE_INTEGRATION.md).</Notice>
      )}

      {o.configured && !o.connected && (
        <div className="space-y-3">
          <p className="text-sm text-muted">
            Save a PDF report, a CSV and a JSON backup of each month to <strong className="text-text">your own</strong> Google Drive. Aturan only asks for permission to
            create and manage its own files, so it can&apos;t see anything else in your Drive, and it never shares your files.
          </p>
          <p className="text-sm text-muted">Aturan keeps 60 days of transactions. Older ones are removed from Aturan only after a copy is safely in your Drive and has been checked.</p>
          <a href="/api/google/connect" className={linkBtn}>Connect Google Drive</a>
        </div>
      )}

      {o.configured && o.connected && (
        <>
          {o.connectionStatus === "reconnect_required" && (
            <Notice tone="error">
              Google Drive needs to be reconnected{o.connectionError ? `: ${o.connectionError}` : "."} Your records are safe: nothing is deleted until a backup is verified.
              <a href="/api/google/connect" className="mt-2 block font-semibold underline">Reconnect Google Drive</a>
            </Notice>
          )}
          <dl>
            <Fact label="Google account">{o.email ?? "Connected"}</Fact>
            <Fact label="Last backup">{formatDateTime(o.lastBackupAt, timeZone)}</Fact>
            <Fact label="Next monthly backup">After {due.label}</Fact>
            <Fact label="Months archived">{o.archivedMonths}</Fact>
            <Fact label="Records waiting for archival">{o.awaitingArchive}</Fact>
            <Fact label="Failed backups">
              {o.failures.length === 0 ? "None" : (
                <span className="text-danger">{o.failures.length}: {periodLabel(o.failures[0].period)}{o.failures[0].error ? `. ${o.failures[0].error}` : ""}</span>
              )}
            </Fact>
            <Fact label="Retention">60 days in Aturan, then archived in Drive</Fact>
          </dl>
          <p className="text-xs text-muted">
            Records older than 60 days are removed from Aturan automatically, but only after the month&apos;s files have been uploaded, read back from Drive and checked.
            If anything fails or Drive is disconnected, nothing is deleted.
          </p>
          <Link href="/archive" className="inline-flex h-12 w-full items-center justify-center rounded-xl border border-border bg-surface-2 font-medium">Open Monthly Archive</Link>
          <DriveControls />
        </>
      )}
    </div>
  );
}
