"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import { usePlatform } from "@/components/autotrack/use-platform";
import { ANDROID_RELEASE } from "@/lib/android-release";
import { BANKS, BANK_IDS, METHOD_IDS, availableMethods, cleanIds, iosChoiceFromStored, type MethodId, type SetupRow } from "@/lib/autotrack";
import { createClient } from "@/lib/supabase/client";

const link = "press inline-flex h-12 items-center justify-center rounded-xl border border-border bg-surface-2 px-4 font-medium hover:border-accent/60";

/** Change the chosen apps and capture methods without going through the whole wizard again. Saves as you tap. */
export function ManagePanel({ userId, initial }: { userId: string; initial: SetupRow }) {
  const [supabase] = useState(() => createClient());
  const platform = usePlatform();
  const [banks, setBanks] = useState<string[]>(() => cleanIds(initial.banks, BANK_IDS));
  const [methods, setMethods] = useState<MethodId[]>(() => cleanIds(initial.methods, METHOD_IDS) as MethodId[]);
  const [state, setState] = useState<"idle" | "saved" | "error">("idle");
  const options = availableMethods(platform, iosChoiceFromStored(initial.os_version));

  const save = useCallback(async (patch: Record<string, unknown>) => {
    const { error } = await supabase.from("autotrack_setups").update(patch).eq("user_id", userId);
    setState(error ? "error" : "saved");
  }, [supabase, userId]);

  function toggleBank(id: string) {
    const next = banks.includes(id) ? banks.filter((b) => b !== id) : [...banks, id];
    setBanks(next);
    void save({ banks: next });
  }

  function toggleMethod(id: MethodId) {
    const next = methods.includes(id) ? methods.filter((m) => m !== id) : [...methods, id];
    setMethods(next);
    void save({ methods: next });
  }

  return (
    <div className="space-y-5">
      <section className="card space-y-3 p-4 sm:p-5" aria-labelledby="m-banks">
        <h2 id="m-banks" className="text-base font-semibold">Your apps</h2>
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {BANKS.map((bank) => {
            const on = banks.includes(bank.id);
            return (
              <li key={bank.id}>
                <button type="button" aria-pressed={on} onClick={() => toggleBank(bank.id)} className={`press relative flex min-h-14 w-full items-center gap-2.5 rounded-2xl border px-3 py-2 text-left ${on ? "border-accent bg-accent/10" : "border-border bg-surface-2 hover:border-accent/60"}`}>
                  <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-xl text-[0.7rem] font-bold" style={{ background: bank.color, color: bank.text }}>{bank.short}</span>
                  <span className="min-w-0 text-sm font-medium leading-tight">{bank.name}</span>
                  {on && <span aria-hidden="true" className="absolute right-1.5 top-1.5 grid size-4 place-items-center rounded-full bg-accent text-accent-ink"><Check size={10} /></span>}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {platform === "android" || initial.platform === "android" ? (
        <section className="card space-y-3 p-4 sm:p-5" aria-labelledby="m-methods">
          <h2 id="m-methods" className="text-base font-semibold">How payments are captured</h2>
          <p className="text-sm text-muted">
            On Android, the Aturan AutoTrack app reads payment notifications on your phone. To pause it, choose which apps it watches, or disconnect the phone, open the app&apos;s Settings tab.
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Link href="/autotrack?step=1" className={link}>Download the app again</Link>
            <a href={ANDROID_RELEASE.releasePage} target="_blank" rel="noreferrer" className={link}>Release notes</a>
          </div>
        </section>
      ) : (
      <section className="card space-y-3 p-4 sm:p-5" aria-labelledby="m-methods">
        <h2 id="m-methods" className="text-base font-semibold">How payments are captured</h2>
        <ul className="space-y-2">
          {options.map(({ method, available, note }) => {
            const on = methods.includes(method.id) && available;
            return (
              <li key={method.id}>
                <button type="button" disabled={!available} aria-pressed={on} onClick={() => toggleMethod(method.id)} className={`press w-full rounded-2xl border p-3.5 text-left ${on ? "border-accent bg-accent/10" : "border-border bg-surface-2"} ${available ? "hover:border-accent/60" : "cursor-not-allowed opacity-60"}`}>
                  <span className="block font-medium">{method.name}</span>
                  <span className={`block text-xs ${available ? "text-muted" : "text-warning"}`}>{note}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      )}

      <p aria-live="polite" className={`text-sm ${state === "error" ? "text-danger" : "text-muted"}`}>
        {state === "saved" ? "Saved." : state === "error" ? "Could not save. Check your internet and try again." : "Changes save as you tap."}
      </p>

      <div className="grid gap-2.5 sm:grid-cols-3">
        <Link href="/autotrack?step=4" className={link}>See the setup steps</Link>
        <Link href="/autotrack?step=5" className={link}>Test the connection</Link>
        <Link href="/dashboard" className={link}>Back to dashboard</Link>
      </div>
    </div>
  );
}
