"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { CURRENCIES } from "@/lib/categories";
import { COMMON_TIME_ZONES } from "@/lib/dates";
import { createClient } from "@/lib/supabase/client";
import { profileInputSchema } from "@/lib/validation";
import { inputClass } from "@/components/ui/field";
import { cleanDisplayName } from "@/lib/greeting";
import { setChosenName } from "@/components/ui/user-name";

export function ProfileForm({ currency, timeZone, name: initialName }: { currency: string; timeZone: string; name: string }) {
  const uid = useId();
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [cur, setCur] = useState(currency);
  const [tz, setTz] = useState(timeZone);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const zones = COMMON_TIME_ZONES.includes(timeZone) ? COMMON_TIME_ZONES : [timeZone, ...COMMON_TIME_ZONES];

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const parsed = profileInputSchema.safeParse({ default_currency: cur, timezone: tz });
    if (!parsed.success) { setMessage({ ok: false, text: "Choose a valid currency and time zone." }); return; }
    setBusy(true);
    setMessage(null);
    const supabase = createClient();
    const cleanName = cleanDisplayName(name);
    const named = await supabase.auth.updateUser({ data: { display_name: cleanName } });
    if (named.error) { setBusy(false); setMessage({ ok: false, text: "Could not save your name. Please try again." }); return; }
    setChosenName(cleanName);
    const { data: claims } = await supabase.auth.getClaims();
    const id = claims?.claims?.sub;
    const { error } = id ? await supabase.from("profiles").update(parsed.data).eq("id", id) : { error: new Error("no session") };
    setBusy(false);
    if (error) { setMessage({ ok: false, text: "Could not save. Please try again." }); return; }
    setMessage({ ok: true, text: "Saved." });
    router.refresh();
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor={`${uid}-name`} className="block text-sm font-medium">Your name</label>
        <input id={`${uid}-name`} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="given-name" placeholder="What should Aturan call you?" className={inputClass} />
        <p className="text-xs text-muted">Used to greet you when you open the app.</p>
      </div>
      <div className="space-y-1.5">
        <label htmlFor={`${uid}-cur`} className="block text-sm font-medium">Default currency</label>
        <select id={`${uid}-cur`} value={cur} onChange={(e) => setCur(e.target.value)} className={inputClass}>
          {CURRENCIES.map((c) => (<option key={c}>{c}</option>))}
        </select>
      </div>
      <div className="space-y-1.5">
        <label htmlFor={`${uid}-tz`} className="block text-sm font-medium">Time zone</label>
        <select id={`${uid}-tz`} value={tz} onChange={(e) => setTz(e.target.value)} className={inputClass}>
          {zones.map((z) => (<option key={z}>{z}</option>))}
        </select>
        <p className="text-xs text-muted">Decides what counts as &ldquo;today&rdquo; and which month a purchase belongs to.</p>
      </div>
      <button type="submit" disabled={busy} className="h-12 w-full rounded-xl bg-accent font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-60">{busy ? "Saving…" : "Save preferences"}</button>
      {message && <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-good" : "text-danger"}`}>{message.text}</p>}
    </form>
  );
}
