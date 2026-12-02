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
      setError("Could not generate a secret. Make sure the database migrations have run, then try again.");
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
      <Card title="1. Endpoint">
        <p className="text-sm text-muted">Your iOS Shortcut sends each notification to this address with a POST request.</p>
        <CopyRow text={endpoint || "…"} onCopy={() => copy(endpoint, "url")} done={copied === "url"} label="Copy endpoint URL" />
        <p className="text-xs text-muted">Use your production address in the Shortcut once you go live. A preview address changes with every branch.</p>
      </Card>

      <Card title="2. Webhook secret">
        {status.has_secret ? (
          <p className="text-sm text-muted">
            A secret is active (ends in <span className="font-mono text-text">{status.secret_hint}</span>)
            {status.last_used_at ? `, last used ${new Date(status.last_used_at).toLocaleString()}` : ", not used yet"}. For safety it can&apos;t be shown again.
          </p>
        ) : (
          <p className="text-sm text-muted">You don&apos;t have a secret yet. Generate one to let the Shortcut save expenses to your account only.</p>
        )}

        {secret && (
          <div className="space-y-3 rounded-xl border border-warning/40 bg-warning/10 p-3">
            <p className="flex gap-2 text-sm text-warning"><ShieldAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />Copy it now. It&apos;s shown only this once and anyone holding it can add expenses to your account.</p>
            <CopyRow text={secret} mono onCopy={() => copy(secret, "secret")} done={copied === "secret"} label="Copy secret" />
          </div>
        )}

        {confirmRotate ? (
          <div className="space-y-3 rounded-xl border border-border bg-surface-2 p-3">
            <p className="text-sm">The current secret will stop working straight away, so you&apos;ll need to update your Shortcut. Continue?</p>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setConfirmRotate(false)} disabled={busy} className="h-12 rounded-xl border border-border font-medium">Cancel</button>
              <button type="button" onClick={generate} disabled={busy} className="h-12 rounded-xl bg-accent font-semibold text-accent-ink disabled:opacity-60">{busy ? "Working…" : "Replace secret"}</button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={status.has_secret ? () => setConfirmRotate(true) : generate} disabled={busy} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-60">
            <KeyRound size={18} aria-hidden="true" />
            {busy ? "Generating…" : status.has_secret ? "Rotate secret" : "Generate secret"}
          </button>
        )}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </Card>

      <Card title="3. Request format">
        <p className="text-sm text-muted">Send JSON with the header <code className="rounded bg-surface-2 px-1">Content-Type: application/json</code>.</p>
        <pre className="overflow-x-auto rounded-xl bg-surface-2 p-3 text-xs leading-relaxed"><code>{bodyExample}</code></pre>
        <button type="button" onClick={() => copy(bodyExample, "body")} className="inline-flex h-11 items-center gap-2 rounded-xl border border-border px-4 text-sm">
          {copied === "body" ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />} Copy example
        </button>
        <p className="text-xs text-muted">Possible answers: success, ignored_promotional_message, ignored_duplicate_transaction, invalid_transaction, unauthorized.</p>
      </Card>

      <Card title="4. Send a test request">
        <p className="text-sm text-muted">
          Right after generating a secret you can send a harmless made-up message (&ldquo;{TEST_MESSAGE}&rdquo;) to check that everything works end to end.
        </p>
        <button type="button" onClick={sendTest} disabled={!secret || testing} className="h-12 w-full rounded-xl border border-border bg-surface-2 font-medium disabled:cursor-not-allowed disabled:opacity-50">
          {testing ? "Sending…" : secret ? "Send test request" : "Generate a secret first"}
        </button>
        {testResult && <p role="status" className="text-sm">{testResult}</p>}
      </Card>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function CopyRow({ text, onCopy, done, label, mono }: { text: string; onCopy: () => void; done: boolean; label: string; mono?: boolean }) {
  return (
    <div className="flex items-stretch gap-2">
      <input readOnly value={text} aria-label={mono ? "Webhook secret" : "Endpoint URL"} onFocus={(e) => e.currentTarget.select()} className={`block h-12 min-w-0 flex-1 rounded-xl border border-border bg-surface-2 px-3 text-sm ${mono ? "font-mono" : ""}`} />
      <button type="button" onClick={onCopy} aria-label={label} className="inline-flex size-12 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-ink hover:bg-accent-strong">
        {done ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
      </button>
    </div>
  );
}
