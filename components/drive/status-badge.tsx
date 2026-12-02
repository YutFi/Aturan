import { LABEL_TONE, type DriveLabel } from "@/lib/backup/status";

const tones = {
  good: "border-accent/40 bg-accent/10 text-accent-strong",
  warn: "border-warning/40 bg-warning/10 text-warning",
  bad: "border-danger/40 bg-danger/10 text-danger",
  neutral: "border-border bg-surface-2 text-muted",
} as const;

export function StatusBadge({ label }: { label: DriveLabel | string }) {
  const tone = LABEL_TONE[label as DriveLabel] ?? "neutral";
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${tones[tone]}`}>{label}</span>;
}
