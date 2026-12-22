"use client";

import { CheckCircle2, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const POLL_MS = 6000;
const GIVE_UP_MS = 10 * 60 * 1000;

type Stats = { captured_count: number | string; last_captured_at: string | null };

async function readCount(): Promise<number | null> {
  const { data, error } = await createClient().rpc("autotrack_stats");
  if (error) return null;
  const row = (Array.isArray(data) ? data[0] : data) as Stats | undefined;
  return row ? Number(row.captured_count) : 0;
}

/**
 * Tells the person whether setup really works. It remembers how many payments came in automatically when
 * the page opened, then checks every few seconds. The first new one turns it green, so nobody has to guess
 * whether the Automation switch is on.
 */
export function FirstPaymentCheck({ onReceived }: { onReceived?: () => void } = {}) {
  const [state, setState] = useState<"waiting" | "received" | "quiet">("waiting");

  useEffect(() => {
    let stopped = false;
    let baseline: number | null = null;
    const started = Date.now();

    async function tick() {
      const n = await readCount();
      if (stopped || n === null) return;
      if (baseline === null) { baseline = n; return; }
      if (n > baseline) { setState("received"); stopped = true; onReceived?.(); return; }
      if (Date.now() - started > GIVE_UP_MS) setState("quiet");
    }

    void tick();
    const id = setInterval(() => { if (!stopped) void tick(); }, POLL_MS);
    return () => { stopped = true; clearInterval(id); };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the check starts once; a new callback must not restart it
  }, []);

  if (state === "received") {
    return (
      <div role="status" className="flex gap-3 rounded-2xl border border-good/40 bg-good/10 p-4 text-sm">
        <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-good" aria-hidden="true" />
        <p><b>It works.</b> Aturan just received a payment from your iPhone.</p>
      </div>
    );
  }
  return (
    <div role="status" className="flex gap-3 rounded-2xl border border-border bg-surface-2 p-4 text-sm">
      <Loader2 size={20} className={`mt-0.5 shrink-0 text-muted ${state === "waiting" ? "animate-spin" : ""}`} aria-hidden="true" />
      <p className="text-muted">
        {state === "waiting"
          ? "Waiting for your next payment alert. You can leave this page open, or carry on. The first payment will show up on your dashboard."
          : "Nothing has arrived yet. After your next payment, if it does not show up, open the Aturan Shortcut and check the Automation switch is green."}
      </p>
    </div>
  );
}
