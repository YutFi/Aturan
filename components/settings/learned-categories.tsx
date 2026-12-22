"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { visibleRules, type CategoryRule } from "@/lib/categoriser";
import { createClient } from "@/lib/supabase/client";

/** What Aturan has learned from category changes, with a way to forget any of it. */
export function LearnedCategories({ rules }: { rules: CategoryRule[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = visibleRules(rules);

  async function forget(rule?: CategoryRule) {
    setBusy(true);
    setError(null);
    const db = createClient().from("category_rules").delete();
    const { error: failed } = rule ? await db.eq("kind", rule.kind).eq("key", rule.key) : await db.not("id", "is", null);
    setBusy(false);
    if (failed) { setError("Could not forget that. Please try again."); return; }
    router.refresh();
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        When you change a category, Aturan remembers it for that shop and uses it next time. It stays in your account and never goes to an outside service.
      </p>
      {shown.length === 0 ? (
        <p className="text-sm text-muted">Nothing learned yet. Change a category on a transaction to teach Aturan.</p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {shown.map((r) => (
            <li key={`${r.kind}:${r.key}`} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="block truncate">{r.kind === "merchant" ? r.key : `Any shop with “${r.key}”`}</span>
                <span className="block text-xs text-muted">{r.category}</span>
              </span>
              <button type="button" disabled={busy} onClick={() => forget(r)} aria-label={`Forget ${r.key}`} className="press inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted">
                <X size={18} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {shown.length > 0 && (
        <button type="button" disabled={busy} onClick={() => forget()} className="press h-11 rounded-xl border border-border px-4 text-sm font-medium disabled:opacity-60">
          Forget everything learned
        </button>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  );
}
