"use client";

import { ExternalLink } from "lucide-react";
import { useActionState } from "react";
import { backupMonthAction, type BackupState } from "@/app/(app)/archive/actions";
import { SubmitButton } from "@/components/ui/button";
import { StatusBadge } from "@/components/drive/status-badge";

export type MonthRow = {
  period: string;
  label: string;
  state: "verified" | "failed" | "running" | "missing" | "current";
  count: number | null;
  verifiedAt: string | null;
  error: string | null;
  files: Array<{ kind: "PDF" | "CSV" | "JSON"; link: string | null }>;
  canGenerate: boolean;
};

const STATE_LABEL = {
  verified: "Backed up and checked",
  failed: "Backup failed",
  running: "Backup pending",
  missing: "Missing: not backed up yet",
  current: "In progress",
} as const;

export function ArchiveMonth({ row }: { row: MonthRow }) {
  const [state, action] = useActionState<BackupState, FormData>(backupMonthAction, { status: "idle" });
  return (
    <li className="rounded-2xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{row.label}</h3>
        <StatusBadge label={STATE_LABEL[row.state]} />
      </div>
      <p className="mt-1 text-sm text-muted">
        {row.count !== null ? `${row.count} record${row.count === 1 ? "" : "s"}` : "No backup yet"}
        {row.verifiedAt ? ` · checked ${row.verifiedAt}` : ""}
      </p>
      {row.error && row.state === "failed" && <p className="mt-1 text-sm text-danger">{row.error}</p>}
      {row.files.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {row.files.map((f) =>
            f.link ? (
              <a key={f.kind} href={f.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent-strong underline">
                {f.kind} <ExternalLink size={13} aria-hidden="true" />
                <span className="sr-only">(opens in Google Drive)</span>
              </a>
            ) : (
              <span key={f.kind} className="text-muted">{f.kind}</span>
            ),
          )}
        </p>
      )}
      {row.canGenerate && (
        <form action={action} className="mt-3">
          <input type="hidden" name="period" value={row.period} />
          <SubmitButton variant="secondary" pendingLabel="Backing up…" className="h-11">
            {row.state === "verified" ? "Generate again" : "Generate monthly report"}
          </SubmitButton>
        </form>
      )}
      {state.status !== "idle" && (
        <p role={state.status === "ok" ? "status" : "alert"} className={`mt-2 text-sm ${state.status === "ok" ? "text-accent-strong" : "text-danger"}`}>{state.message}</p>
      )}
    </li>
  );
}
