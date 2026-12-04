"use client";

import { Check, Copy, KeyRound, ShieldAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";

export type SecretStatus = { has_secret: boolean; secret_hint: string | null; created_at: string | null; last_used_at: string | null };

const subscribe = () => () => {};

const TEST_MESSAGE = "RM1.00 spent at Aturan Setup Test using card ending 0000.";

export function WebhookPanel({ status }: { status: SecretStatus }) {
  const router = useRouter();
  const origin = useSyncExternalStore(subscribe, () => window.location.origin, () => "");
  const endpoint = `${origin}/api/ingest`;
  const [secret, setSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"secret" | "url" | "body" | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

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
    setTestResult(null);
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

  async function sendTest() {
    if (!secret) return;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ webhook_secret: secret, raw_text: TEST_MESSAGE, source: "Setup test" }),
      });
      const json = await res.json().catch(() => null);
      setTestResult(
        json?.status === "success" ? "Success. A RM1.00 test expense was saved (source: Setup test). You can delete it in Settings."
          : json?.status === "ignored_duplicate_transaction" ? "Reached the API. It treated this as a duplicate of a test you just sent, which is the duplicate guard working."
          : `The API answered "${json?.status ?? res.status}". ${json?.message ?? ""}`,
      );
    } catch {
      setTestResult("Could not reach the API. Check your connection.");
    }
    setTesting(false);
  }

  const bodyExample = JSON.stringify({ webhook_secret: secret ?? "<your secret>", raw_text: "<notification text>", source: "Maybank Notification" }, null, 2);

  return (
    <div className="space-y-5">
      <Card title="Your address and key">
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Your Aturan address</h3>
          <p className="text-sm text-muted">This tells the Shortcut where to send your payment messages. Tap the green button to copy it.</p>
          <CopyRow text={endpoint || "…"} onCopy={() => copy(endpoint, "url")} done={copied === "url"} label="Copy my Aturan address" fieldLabel="Your Aturan address" />
        </div>

        <div className="space-y-3 border-t border-border pt-4">
          <h3 className="text-sm font-semibold">Your key</h3>
          {status.has_secret ? (
            <p className="text-sm text-muted">
              You already have a key (it ends in <span className="font-mono text-text">{status.secret_hint}</span>)
              {status.last_used_at ? `, last used ${new Date(status.last_used_at).toLocaleString()}` : ", not used yet"}. For safety it cannot be shown again. If you lost it, make a new one.
            </p>
          ) : (
            <p className="text-sm text-muted">The key proves to Aturan that a message really came from your phone. Tap the button to make yours.</p>
          )}

          {secret && (
            <div className="space-y-3 rounded-xl border border-warning/40 bg-warning/10 p-3">
              <p className="flex gap-2 text-sm text-warning"><ShieldAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />Copy it now. It is shown only once, and anyone who has it can add expenses to your account.</p>
              <CopyRow text={secret} mono onCopy={() => copy(secret, "secret")} done={copied === "secret"} label="Copy my key" fieldLabel="Your key" />
            </div>
          )}

          {confirmRotate ? (
            <div className="space-y-3 rounded-xl border border-border bg-surface-2 p-3">
              <p className="text-sm">Your old key will stop working straight away, so you will need to paste the new one into the Shortcut. Continue?</p>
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
      </Card>

      <Card title="Check that it works">
        <p className="text-sm text-muted">
          After you make your key, you can send a made-up message (&ldquo;{TEST_MESSAGE}&rdquo;) to check that everything is connected. You can delete the test later in Settings.
        </p>
        <button type="button" onClick={sendTest} disabled={!secret || testing} className="press h-12 w-full rounded-xl border border-border bg-surface-2 font-medium disabled:cursor-not-allowed disabled:opacity-50">
          {testing ? "Sending…" : secret ? "Send a test message" : "Make your key first"}
        </button>
        {testResult && <p role="status" className="text-sm">{testResult}</p>}
      </Card>

      <details className="card px-4 py-3 text-sm">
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
    <section className="card space-y-3 p-4 sm:p-5">
      <h2 className="text-base font-semibold">{title}</h2>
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
