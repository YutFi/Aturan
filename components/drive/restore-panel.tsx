"use client";

import { useActionState, useState } from "react";
import { restoreAction, type RestoreState } from "@/app/(app)/archive/actions";
import { Notice } from "@/components/ui/notice";
import { MAX_RESTORE_BYTES } from "@/lib/backup/limits";

type Option = { period: string; label: string };

const btn = "inline-flex h-12 w-full items-center justify-center rounded-xl border border-border bg-surface-2 px-4 font-medium disabled:opacity-60";

/** Restore records from a monthly JSON backup: preview first, then confirm by typing RESTORE. */
export function RestorePanel({ options }: { options: Option[] }) {
  const [state, action, pending] = useActionState<RestoreState, FormData>(restoreAction, { status: "idle" });
  const [source, setSource] = useState<"drive" | "file">(options.length > 0 ? "drive" : "file");
  const [typed, setTyped] = useState("");
  // React clears a form's fields after it submits, so the chosen month and file are kept in state
  // and sent as hidden fields. Otherwise the second step (the confirmation) would lose them.
  const [period, setPeriod] = useState(options[0]?.period ?? "");
  const [fileText, setFileText] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);

  async function onFile(file: File | undefined) {
    setFileError(null);
    setFileText("");
    if (!file) return;
    if (file.size > MAX_RESTORE_BYTES) { setFileError("This file is too large to restore in one go."); return; }
    setFileText(await file.text());
  }
  const p = state.preview;

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="period" value={period} />
      <input type="hidden" name="text" value={source === "file" ? fileText : ""} />
      <p className="text-sm text-muted">
        Put records from a monthly backup back into Aturan. You see what would change first. Records already in Aturan are never changed or duplicated.
      </p>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Where is the backup?</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="source" value="drive" checked={source === "drive"} onChange={() => setSource("drive")} disabled={options.length === 0} />
          My Google Drive archive {options.length === 0 && <span className="text-muted">(none yet)</span>}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="source" value="file" checked={source === "file"} onChange={() => setSource("file")} />
          A file from my device (Aturan_Backup_…json)
        </label>
      </fieldset>

      {source === "drive" ? (
        <div className="space-y-1.5">
          <label htmlFor="restore-period" className="block text-sm font-medium">Month</label>
          <select id="restore-period" value={period} onChange={(e) => setPeriod(e.target.value)} className="block h-12 w-full rounded-xl border border-border bg-surface-2 px-4">
            {options.map((o) => <option key={o.period} value={o.period}>{o.label}</option>)}
          </select>
        </div>
      ) : (
        <div className="space-y-1.5">
          <label htmlFor="restore-file" className="block text-sm font-medium">Backup file</label>
          <input id="restore-file" type="file" accept="application/json,.json" onChange={(e) => void onFile(e.target.files?.[0])} className="block w-full text-sm" />
          {fileError && <p role="alert" className="text-sm text-danger">{fileError}</p>}
        </div>
      )}

      <button type="submit" name="intent" value="preview" disabled={pending} className={btn}>{pending ? "Reading…" : "Preview restore"}</button>

      {state.status === "error" && <Notice tone="error">{state.message}</Notice>}

      {p && (state.status === "preview" || state.status === "done") && (
        <div className="space-y-3 rounded-xl border border-border p-4">
          <h3 className="font-semibold">{p.period}</h3>
          <ul className="space-y-1 text-sm">
            <li><strong>{p.newCount}</strong> record{p.newCount === 1 ? "" : "s"} would be restored</li>
            <li><strong>{p.duplicateCount}</strong> already in Aturan, skipped</li>
            {p.invalid > 0 && <li><strong>{p.invalid}</strong> unreadable, skipped</li>}
            <li className="text-muted">{p.total} in the file</li>
          </ul>
          {state.status === "preview" && p.newCount > 0 && (
            <div className="space-y-2">
              <p className="text-sm text-muted">Restored records stay in Aturan for 60 days, then are archived again. Nothing existing is overwritten.</p>
              <label htmlFor="restore-confirm" className="block text-sm font-medium">Type RESTORE to confirm</label>
              <input id="restore-confirm" name="confirm" autoComplete="off" autoCapitalize="characters" value={typed} onChange={(e) => setTyped(e.target.value)} className="block h-12 w-full rounded-xl border border-border bg-surface-2 px-4" />
              <button type="submit" name="intent" value="restore" disabled={pending || typed.trim() !== "RESTORE"} className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-accent px-5 font-semibold text-accent-ink disabled:cursor-not-allowed disabled:opacity-40">
                {pending ? "Restoring…" : `Restore ${p.newCount} record${p.newCount === 1 ? "" : "s"}`}
              </button>
              {state.message && <p role="alert" className="text-sm text-danger">{state.message}</p>}
            </div>
          )}
        </div>
      )}
      {state.status === "done" && <Notice tone="success">{state.message}</Notice>}
    </form>
  );
}
