"use client";

import { Check, Copy, Download, KeyRound, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

const big = "press inline-flex h-14 w-full items-center justify-center gap-2 rounded-2xl px-5 text-base font-semibold disabled:cursor-not-allowed disabled:opacity-60";
const solid = `${big} bg-accent text-accent-ink hover:bg-accent-strong`;
const outline = `${big} border border-border bg-surface-2 hover:border-accent/60`;

/** Writes to the clipboard. Returns false when the phone refuses, so the page can show a Copy button instead. */
async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

/**
 * The one thing the Shortcut needs from the person: a personal key, made with one big button.
 * The key is made on the server, shown once as dots, and never written anywhere but the clipboard.
 * `shortcutUrl` is set for the "add" panel, which only has the big Add Shortcut button.
 */
export function KeyPanel({ hasSecret, shortcutUrl, panel }: { hasSecret: boolean; shortcutUrl: string | null; panel: "codes" | "add" }) {
  const [key, setKey] = useState<string | null>(null);
  const [keyCopied, setKeyCopied] = useState(false);
  const [made, setMade] = useState(hasSecret);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmNew, setConfirmNew] = useState(false);

  if (panel === "add") {
    return shortcutUrl ? (
      <a href={shortcutUrl} rel="noopener noreferrer" className={solid}>
        <Download size={20} aria-hidden="true" /> Add Shortcut to my iPhone
      </a>
    ) : (
      <p className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">The Shortcut link has not been set up yet. Ask the person who runs Aturan to add it.</p>
    );
  }

  async function makeKey() {
    setBusy(true);
    setError(null);
    const { data, error: rpcError } = await createClient().rpc("rotate_webhook_secret");
    setBusy(false);
    setConfirmNew(false);
    if (rpcError || typeof data !== "string") {
      setError("Could not make your key. Please try again in a moment.");
      return;
    }
    setKey(data);
    setMade(true);
    // Most phones allow this straight after a tap. If not, the Copy button below does it.
    setKeyCopied(await copyText(data));
  }

  async function copyKey() {
    if (!key) return;
    const ok = await copyText(key);
    setKeyCopied(ok);
    if (!ok) setError("Your phone did not allow copying. Press and hold the key below, then tap Copy.");
  }

  return (
    <div className="space-y-3">
      {confirmNew ? (
        <div className="space-y-3 rounded-2xl border border-border bg-surface-2 p-4">
          <p className="text-sm">Your old key stops working straight away, so you will paste the new one into the Shortcut. Continue?</p>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={() => setConfirmNew(false)} disabled={busy} className="press h-12 rounded-xl border border-border font-medium">Cancel</button>
            <button type="button" onClick={makeKey} disabled={busy} className="press h-12 rounded-xl bg-accent font-semibold text-accent-ink disabled:opacity-60">{busy ? "Working…" : "Make a new key"}</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={made && !key ? () => setConfirmNew(true) : makeKey} disabled={busy} className={key ? outline : solid}>
          <KeyRound size={20} aria-hidden="true" />
          {busy ? "Making your key…" : key ? "Make another key" : made ? "Make a new key" : "Make my key and copy it"}
        </button>
      )}

      {key && (
        <div className="space-y-3 rounded-2xl border border-warning/40 bg-warning/10 p-4">
          <p className="flex gap-2 text-sm text-warning"><ShieldAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />{keyCopied ? "Your key is copied. It will not be shown again, so paste it into the Shortcut next." : "Tap Copy now. Your key will not be shown again."}</p>
          <div className="flex items-stretch gap-2">
            <input readOnly value={key} aria-label="Your key" onFocus={(e) => e.currentTarget.select()} className="block h-12 min-w-0 flex-1 rounded-xl border border-border bg-surface-2 px-3 font-mono text-sm" />
            <button type="button" onClick={copyKey} aria-label="Copy my key" className="press inline-flex size-12 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-ink">
              {keyCopied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
            </button>
          </div>
        </div>
      )}
      {made && !key && <p className="text-sm text-muted">You already have a key. It cannot be shown again. Make a new one if you lost it.</p>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <p className="text-xs text-muted">Never send your key to anyone or put it in a screenshot.</p>
    </div>
  );
}
