/** Plain-language state of the Google Drive backup, for the Settings dashboard and the banner. */
import { addMonths, currentYearMonth, MONTH_LABELS, type YearMonth } from "@/lib/dates";

export type DriveLabel =
  | "Not configured"
  | "Not connected"
  | "Connected"
  | "Backup completed"
  | "Backup pending"
  | "Backup failed"
  | "Reconnection required";

export type RunLite = { period: string; status: "running" | "verified" | "failed"; error: string | null };

export function driveStatusLabel(o: {
  configured: boolean;
  connected: boolean;
  connectionStatus: string | null;
  runs: RunLite[];
  /** Records older than 60 days that are not yet covered by a verified backup. */
  awaitingArchive: number;
}): DriveLabel {
  if (!o.configured) return "Not configured";
  if (!o.connected) return "Not connected";
  if (o.connectionStatus === "reconnect_required") return "Reconnection required";
  if (o.runs.some((r) => r.status === "failed")) return "Backup failed";
  if (o.runs.some((r) => r.status === "running") || o.awaitingArchive > 0) return "Backup pending";
  if (o.runs.some((r) => r.status === "verified")) return "Backup completed";
  return "Connected";
}

/** When the next monthly backup is due: the first day of next month, in the user's time zone. */
export function nextBackupDue(now: Date, timeZone: string): { ym: YearMonth; label: string } {
  const next = addMonths(currentYearMonth(now, timeZone), 1);
  return { ym: next, label: `1 ${MONTH_LABELS[next.month - 1]} ${next.year}` };
}

export function formatDateTime(iso: string | null, timeZone: string): string {
  if (!iso) return "Never";
  return new Intl.DateTimeFormat("en-MY", { timeZone, dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
}

/** "2026-09" -> "September 2026" */
export function periodLabel(period: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(period);
  if (!m) return period;
  return `${MONTH_LABELS[Number(m[2]) - 1]} ${m[1]}`;
}

export const LABEL_TONE: Record<DriveLabel, "good" | "warn" | "bad" | "neutral"> = {
  "Not configured": "neutral",
  "Not connected": "neutral",
  Connected: "good",
  "Backup completed": "good",
  "Backup pending": "warn",
  "Backup failed": "bad",
  "Reconnection required": "bad",
};
