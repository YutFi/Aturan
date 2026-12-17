"use client";

import { Download, KeyRound, Link2 } from "lucide-react";
import { useState } from "react";
import { buildConnectUrl } from "@/lib/shortcut-connect";
import { createClient } from "@/lib/supabase/client";

const big = "press inline-flex h-14 w-full items-center justify-center gap-2 rounded-2xl px-5 text-base font-semibold disabled:cursor-not-allowed disabled:opacity-60";
const solid = `${big} bg-accent text-accent-ink hover:bg-accent-strong`;

/** The one-tap button that opens the Shortcut's iCloud link. */
export function AddShortcutPanel({ shortcutUrl }: { shortcutUrl: string | null }) {
  return shortcutUrl ? (
    <a href={shortcutUrl} rel="noopener noreferrer" className={solid}>
      <Download size={20} aria-hidden="true" /> Add Shortcut to my iPhone
    </a>
  ) : (
    <p className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">The Shortcut link has not been set up yet. Ask the person who runs Aturan to add it.</p>
  );
}

/**
 * Connects the Shortcut to the account with no copying and no pasting. Two taps: the first makes the key
 * (it has to wait for the server, so it cannot also open another app), the second is a real link that
 * opens the Shortcuts app with the key. The key stays in this page's memory and is never shown.
 */
export function ConnectPanel({ hasSecret }: { hasSecret: boolean }) {
  const [link, setLink] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmNew, setConfirmNew] = useState(false);

  async function makeKey() {
    setBusy(true);
    setError(null);
    const { data, error: rpcError } = await createClient().rpc("rotate_webhook_secret");
    setBusy(false);
    setConfirmNew(false);
    const url = typeof data === "string" ? buildConnectUrl(data) : null;
    if (rpcError || !url) {
      setError("Could not make your key. Please try again in a moment.");
      return;
    }
    setLink(url);
    setOpened(false);
  }

  if (link) {
    return (
      <div className="space-y-3">
        <a href={link} onClick={() => setOpened(true)} className={solid}>
          <Link2 size={20} aria-hidden="true" /> {opened ? "Connect again" : "Connect my Shortcut"}
        </a>
        <p className="text-sm text-muted">
          {opened
            ? "Did the Shortcuts app say it is connected? If yes, come back here and go on. If not, tap the button again."
            : "Tap the button. The Shortcuts app opens and connects by itself, then you can come back here."}
        </p>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {confirmNew ? (
        <div className="space-y-3 rounded-2xl border border-border bg-surface-2 p-4">
          <p className="text-sm">You already have a key. This makes a new one, and the old one stops working straight away. Your Shortcut gets the new one on the next tap. Continue?</p>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={() => setConfirmNew(false)} disabled={busy} className="press h-12 rounded-xl border border-border font-medium">Cancel</button>
            <button type="button" onClick={makeKey} disabled={busy} className="press h-12 rounded-xl bg-accent font-semibold text-accent-ink disabled:opacity-60">{busy ? "Working…" : "Make a new key"}</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={hasSecret ? () => setConfirmNew(true) : makeKey} disabled={busy} className={solid}>
          <KeyRound size={20} aria-hidden="true" /> {busy ? "Making your key…" : hasSecret ? "Make a new key" : "Make my key"}
        </button>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <p className="text-xs text-muted">Never send your key to anyone or put it in a screenshot.</p>
    </div>
  );
}
