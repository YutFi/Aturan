"use client";

import { Check, Copy, KeyRound, ShieldAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";

export type SecretStatus = { has_secret: boolean; secret_hint: string | null; created_at: string | null; last_used_at: string | null };

const subscribe = () => () => {};

export function WebhookPanel({ status }: { status: SecretStatus }) {
  const router = useRouter();
  const origin = useSyncExternalStore(subscribe, () => window.location.origin, () => "");
  const endpoint = `${origin}/api/ingest`;
  const [secret, setSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"secret" | "url" | "body" | null>(null);

  async function copy(text: string, what: "secret" | "url" | "body") {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setError("Copy did not work. Press and hold the text to copy it.");
    }
  }

  async function generate() {
    setBusy(true);
    setError(null);
    const { data, error: rpcError } = await createClient().rpc("rotate_webhook_secret");
    setBusy(false);
    setConfirmRotate(false);
    if (rpcError || typeof data !== "string") {
      setError("Could not generate a secret. Please try again in a moment.");
      return;
    }
    setSecret(data);
    router.refresh();
  }

  const bodyExample = JSON.stringify({ webhook_secret: secret ?? "<your secret>", raw_text: "<notification text>", source: "Maybank Notification" }, null, 2);

  return (
    <div className="space-y-5">
      <Card title="Your key">
        <div className="space-y-3">
          {status.has_secret ? (
            <p className="text-sm text-muted">
              You have a key ending in <span className="font-mono text-text">{status.secret_hint}</span>
              {status.last_used_at ? `, last used ${new Date(status.last_used_at).toLocaleString()}` : ", not used yet"}. It can&apos;t be shown again. Lost it? Make a new one.
            </p>
          ) : (
            <p className="text-sm text-muted">Your key shows Aturan that a payment came from your phone. Tap to make one.</p>
          )}

          {secret && (
            <div className="space-y-3 rounded-xl border border-warning/40 bg-warning/10 p-3">
              <p className="flex gap-2 text-sm text-warning"><ShieldAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />Copy it now. It is shown only once. Anyone with it can add expenses to your account.</p>
              <CopyRow text={secret} mono onCopy={() => copy(secret, "secret")} done={copied === "secret"} label="Copy my key" fieldLabel="Your key" />
            </div>
          )}

          {confirmRotate ? (
            <div className="space-y-3 rounded-xl border border-border bg-surface-2 p-3">
              <p className="text-sm">Your old key stops working straight away. You will need to connect again. Continue?</p>
              <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={() => setConfirmRotate(false)} disabled={busy} className="press h-12 rounded-xl border border-border font-medium">Cancel</button>
                <button type="button" onClick={generate} disabled={busy} className="press h-12 rounded-xl bg-accent font-semibold text-accent-ink disabled:opacity-60">{busy ? "Working…" : "Make a new key"}</button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={status.has_secret ? () => setConfirmRotate(true) : generate} disabled={busy} className="press inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-60">
              <KeyRound size={18} aria-hidden="true" />
              {busy ? "Making your key…" : status.has_secret ? "Make a new key" : "Make my key"}
            </button>
          )}
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        </div>

        <details className="pt-1 text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center text-muted">Your address (for advanced use)</summary>
          <div className="space-y-2 pb-2">
            <p className="text-muted">Where the Shortcut sends your payments.</p>
            <CopyRow text={endpoint || "…"} onCopy={() => copy(endpoint, "url")} done={copied === "url"} label="Copy my Aturan address" fieldLabel="Your Aturan address" />
          </div>
        </details>
      </Card>

      <details className="rounded-xl border border-border px-4 py-1 text-sm">
        <summary className="flex min-h-11 cursor-pointer items-center font-medium">For developers: request format</summary>
        <div className="mt-3 space-y-3">
          <p className="text-muted">Send JSON with the header <code className="rounded bg-surface-2 px-1">Content-Type: application/json</code>.</p>
          <pre className="overflow-x-auto rounded-xl bg-surface-2 p-3 text-xs leading-relaxed"><code>{bodyExample}</code></pre>
          <button type="button" onClick={() => copy(bodyExample, "body")} className="press inline-flex h-11 items-center gap-2 rounded-xl border border-border px-4 text-sm">
            {copied === "body" ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />} Copy example
          </button>
          <p className="text-xs text-muted">Read the friendly sentence from <code>message</code> to show it on the phone. <code>status</code> is a short code: success, ignored_promotional_message, ignored_duplicate_transaction, invalid_transaction, unauthorized.</p>
        </div>
      </details>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="sr-only">{title}</h2>
      {children}
    </section>
  );
}

function CopyRow({ text, onCopy, done, label, fieldLabel, mono }: { text: string; onCopy: () => void; done: boolean; label: string; fieldLabel: string; mono?: boolean }) {
  return (
    <div className="flex items-stretch gap-2">
      <input readOnly value={text} aria-label={fieldLabel} onFocus={(e) => e.currentTarget.select()} className={`block h-12 min-w-0 flex-1 rounded-xl border border-border bg-surface-2 px-3 text-sm ${mono ? "font-mono" : ""}`} />
      <button type="button" onClick={onCopy} aria-label={label} className="inline-flex size-12 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-ink hover:bg-accent-strong">
        {done ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
      </button>
    </div>
  );
}
