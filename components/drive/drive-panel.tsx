import Link from "next/link";
import { Notice } from "@/components/ui/notice";
import { DriveControls } from "@/components/drive/drive-controls";
import { StatusBadge } from "@/components/drive/status-badge";
import type { DriveOverview } from "@/lib/backup/overview";
import { formatDateTime, nextBackupDue, periodLabel } from "@/lib/backup/status";
import { nowMs } from "@/lib/clock";

const FLASH: Record<string, { tone: "success" | "error" | "info"; text: string }> = {
  connected: { tone: "success", text: "Google Drive connected. Your first backup will run soon, or tap Back up now." },
  denied: { tone: "info", text: "Google Drive was not connected. Nothing was changed." },
  scope: { tone: "error", text: "Google Drive was not connected. Try again and keep every box ticked." },
  failed: { tone: "error", text: "Could not connect Google Drive. Please try again." },
  not_configured: { tone: "error", text: "Google Drive backup is not available yet." },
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
        <Notice tone="info">Google Drive backup is not available yet. Ask the person who runs Aturan to turn it on.</Notice>
      )}

      {o.configured && !o.connected && (
        <div className="space-y-3">
          <p className="text-sm text-muted">Keep a safe copy of every month in <strong className="text-text">your own</strong> Google Drive. Aturan can only see its own files there.</p>
          <p className="text-sm text-muted">Payments older than 60 days are cleared from Aturan, but only after the copy is saved and checked.</p>
          <a href="/api/google/connect" className={linkBtn}>Connect Google Drive</a>
        </div>
      )}

      {o.configured && o.connected && (
        <>
          {o.connectionStatus === "reconnect_required" && (
            <Notice tone="error">
              Google Drive needs to be connected again{o.connectionError ? `: ${o.connectionError}` : "."} Your records are safe.
              <a href="/api/google/connect" className="mt-2 block font-semibold underline">Reconnect Google Drive</a>
            </Notice>
          )}
          <dl>
            <Fact label="Google account">{o.email ?? "Connected"}</Fact>
            <Fact label="Last backup">{formatDateTime(o.lastBackupAt, timeZone)}</Fact>
            <Fact label="Next backup">After {due.label}</Fact>
            <Fact label="Months saved">{o.archivedMonths}</Fact>
            {o.failures.length > 0 && (
              <Fact label="Problem">
                <span className="text-danger">{periodLabel(o.failures[0].period)}{o.failures[0].error ? `. ${o.failures[0].error}` : ""}</span>
              </Fact>
            )}
          </dl>
          <p className="text-xs text-muted">Payments older than 60 days are cleared from Aturan once they are safely in Drive. If anything goes wrong, nothing is deleted.</p>
          <Link href="/archive" className="inline-flex h-12 w-full items-center justify-center rounded-xl border border-border bg-surface-2 font-medium">See saved months</Link>
          <DriveControls />
        </>
      )}
    </div>
  );
}
