"use client";

import { ArrowLeft, CheckCircle2, CloudUpload, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AndroidWizard } from "@/components/autotrack/android-wizard";
import { usePlatform } from "@/components/autotrack/use-platform";
import { Confetti } from "@/components/autotrack/confetti";
import { FirstPaymentCheck } from "@/components/autotrack/first-payment-check";
import { Hero } from "@/components/autotrack/hero";
import { PhoneMock } from "@/components/autotrack/phone-mock";
import { GuideShot } from "@/components/setup/guide-shot";
import { AddShortcutPanel, ConnectPanel } from "@/components/setup/key-panel";
import {
  BANKS, METHOD_IDS, WIZARD_STEPS, availableMethods, cleanIds, iosChoiceFromStored, iosStepFromUrl, resumeStep,
  type IosVersionChoice, type MethodId, type SetupRow,
} from "@/lib/autotrack";
import { TUTORIALS } from "@/lib/autotrack-steps";
import { createClient } from "@/lib/supabase/client";

const primary = "press inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 font-semibold text-accent-ink hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-50";
const secondary = "press inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface-2 px-5 font-medium hover:border-accent/60";

export function AutoTrackWizard({ userId, initial, startStep = null, hasSecret = false, shortcutUrl = null }: { userId: string; initial: SetupRow | null; startStep?: number | null; hasSecret?: boolean; shortcutUrl?: string | null }) {
  const router = useRouter();
  const [supabase] = useState(() => createClient());

  const [step, setStep] = useState(() => startStep !== null ? iosStepFromUrl(startStep) : resumeStep(initial));
  const [dir, setDir] = useState(1);
  const [methods, setMethods] = useState<MethodId[]>(() => cleanIds(initial?.methods, METHOD_IDS) as MethodId[]);
  const [iosVersion, setIosVersion] = useState<IosVersionChoice>(iosChoiceFromStored(initial?.os_version));
  const [tutorialMethod, setTutorialMethod] = useState<MethodId | null>(null);
  const [tutorialIndex, setTutorialIndex] = useState(0);
  const [saveError, setSaveError] = useState(false);

  const platform = usePlatform();

  // Make sure this person has a row. Insert-only and harmless if it already exists.
  useEffect(() => {
    void supabase.from("autotrack_setups").upsert({ user_id: userId }, { onConflict: "user_id", ignoreDuplicates: true }).then(({ error }) => setSaveError(Boolean(error)));
  }, [supabase, userId]);

  const save = useCallback(async (patch: Record<string, unknown>) => {
    const { error } = await supabase.from("autotrack_setups").update(patch).eq("user_id", userId);
    setSaveError(Boolean(error));
    return !error;
  }, [supabase, userId]);

  const go = useCallback((next: number) => {
    setDir(next >= step ? 1 : -1);
    setStep(next);
    void save({ current_step: next });
  }, [save, step]);

  // Every new screen starts at the top, so the picture is the first thing they see.
  useEffect(() => { window.scrollTo({ top: 0 }); }, [step, tutorialIndex]);

  const options = availableMethods(platform, iosVersion);
  // There is only one way now, so whatever works on this iPhone is what they get.
  const chosen = options.filter((o) => o.available).map((o) => o.method.id);
  const activeMethod: MethodId | null = tutorialMethod && chosen.includes(tutorialMethod) ? tutorialMethod : (chosen[0] ?? null);
  const tutorial = activeMethod ? TUTORIALS[activeMethod] : [];

  async function skip() {
    await save({ skipped: true });
    router.push("/dashboard");
    router.refresh();
  }

  function chooseIos(v: IosVersionChoice) {
    setIosVersion(v);
    void save({ os_version: v === "27-plus" ? "27+" : v === "26-or-older" ? "older" : null, platform });
    // Pick the best way for them. 27+ gets notifications. Older phones cannot use that one.
    const next = v === "27-plus"
      ? (methods.includes("ios-notification") ? methods : [...methods, "ios-notification" as MethodId])
      : methods.filter((m) => m !== "ios-notification");
    if (next.length !== methods.length) {
      setMethods(next);
      void save({ methods: next });
    }
  }

  async function finish(to = "/dashboard") {
    await save({ completed_at: new Date().toISOString(), current_step: WIZARD_STEPS });
    router.push(to);
    router.refresh();
  }

  const style = { "--dir": `${dir * 24}px` } as React.CSSProperties;

  // Android uses the Aturan AutoTrack app instead of Shortcuts; it has its own six steps.
  if (platform === "android") return <AndroidWizard userId={userId} initial={initial} startStep={startStep} />;

  return (
    <div className="mx-auto w-full max-w-xl pb-10">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-muted" aria-live="polite">Step {step} of {WIZARD_STEPS}{step === 3 && tutorial.length > 0 ? ` · part ${Math.min(tutorialIndex, tutorial.length - 1) + 1} of ${tutorial.length}` : ""}</p>
          <div role="progressbar" aria-valuemin={1} aria-valuemax={WIZARD_STEPS} aria-valuenow={step} aria-label="Setup progress" className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${(step / WIZARD_STEPS) * 100}%`, background: "var(--grad)" }} />
          </div>
        </div>
        {step < WIZARD_STEPS && <button type="button" onClick={skip} className="press h-11 shrink-0 rounded-xl px-3 text-sm text-muted hover:text-text">Skip for now</button>}
      </div>

      {saveError && (
        <p role="alert" className="mb-4 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">
          Your progress could not be saved. Check your internet. If it keeps happening, the latest database update may not be applied yet.
        </p>
      )}

      <section key={step} className="card at-step space-y-5 p-5 sm:p-7" style={style} aria-labelledby="at-title">
        {step === 1 && (
          <>
            <Hero />
            <div className="space-y-2 text-center">
              <h1 id="at-title" className="text-3xl font-bold tracking-tight">Your expenses, tracked effortlessly.</h1>
              <p className="text-muted">Aturan can note down your payments for you. Setup takes about five minutes, one small step at a time.</p>
            </div>
            <div className="space-y-2.5">
              <button type="button" onClick={() => go(2)} className={primary}>Get started</button>
              <button type="button" onClick={skip} className={secondary}>Skip for now</button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div className="space-y-1.5">
              <h1 id="at-title" className="text-2xl font-bold tracking-tight">Which iPhone do you have?</h1>
              <p className="text-muted">Aturan reads the payment alert your bank or wallet app shows. This needs iOS 27 or later.</p>
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">iOS version <span className="font-normal text-muted">(Settings, General, About)</span></legend>
              {([["27-plus", "iOS 27 or later"], ["26-or-older", "iOS 26 or older"], ["not-sure", "I am not sure"]] as const).map(([value, label]) => (
                <label key={value} className={`press flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border px-4 ${iosVersion === value ? "border-accent bg-accent/10" : "border-border bg-surface-2"}`}>
                  <input type="radio" name="ios-version" value={value} checked={iosVersion === value} onChange={() => chooseIos(value)} className="size-4 accent-[var(--accent)]" />
                  <span>{label}</span>
                </label>
              ))}
            </fieldset>
            {options.map(({ method, available, note }) => (
              <div key={method.id} className={`rounded-2xl border p-4 ${available ? "border-accent bg-accent/10" : "border-border bg-surface-2"}`}>
                <span className="block font-medium">{method.name}</span>
                <span className={`mt-0.5 block text-sm ${available ? "text-muted" : "text-warning"}`}>{note}</span>
              </div>
            ))}
            {chosen.length === 0 && (
              <button type="button" onClick={skip} className={secondary}>Skip for now</button>
            )}
            <Nav onBack={() => go(1)} onNext={() => { setTutorialIndex(0); setTutorialMethod(chosen[0] ?? null); setMethods(chosen); void save({ methods: chosen }); go(3); }} disabled={chosen.length === 0} />
          </>
        )}

        {step === 3 && activeMethod && tutorial.length > 0 && (
          <>
            <div className="space-y-1.5">
              <h1 id="at-title" className="text-2xl font-bold tracking-tight">Follow these steps.</h1>
              {chosen.length > 1 && (
                <div role="tablist" aria-label="Capture method" className="flex flex-wrap gap-2 pt-1">
                  {chosen.map((m) => (
                    <button key={m} type="button" role="tab" aria-selected={m === activeMethod} onClick={() => { setTutorialMethod(m); setTutorialIndex(0); }} className={`press h-11 rounded-xl border px-3 text-sm ${m === activeMethod ? "border-accent bg-accent/10 font-semibold" : "border-border bg-surface-2"}`}>
                      {options.find((o) => o.method.id === m)?.method.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {(() => {
              const current = tutorial[Math.min(tutorialIndex, tutorial.length - 1)];
              return (
                <div key={`${activeMethod}-${tutorialIndex}`} className="at-step space-y-4" style={style}>
                  {(() => {
                    const text = (
                      <div className="space-y-1.5">
                        {current.optional && <p className="text-xs font-semibold uppercase tracking-wide text-accent-strong">Only if needed</p>}
                        <h2 className="text-xl font-semibold">{current.title}</h2>
                        <p className="text-muted">{current.body}</p>
                        {current.why && <p className="rounded-xl bg-surface-2 px-3.5 py-2.5 text-sm"><span className="font-semibold">Good to know: </span>{current.why}</p>}
                        {current.parts && (
                          <ol className="space-y-4 pt-3">
                            {current.parts.map((part, n) => (
                              <li key={part.title} className="space-y-3 rounded-2xl border border-border bg-surface-2/60 p-4">
                                <div className="flex items-start gap-3">
                                  <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-sm font-bold text-accent-ink">{n + 1}</span>
                                  <div className="min-w-0 space-y-1.5">
                                    <h3 className="text-lg font-semibold leading-snug">{part.title}</h3>
                                    <p className="text-muted">{part.body}</p>
                                  </div>
                                </div>
                                {part.panel === "connect" ? <ConnectPanel hasSecret={hasSecret} /> : part.panel === "add" && <AddShortcutPanel shortcutUrl={shortcutUrl} />}
                                {part.images?.map((img) => <GuideShot key={img.src} image={img} />)}
                                {part.showApps && (
                                  <div className="space-y-2">
                                    <h4 className="text-sm font-semibold">Common names to look for</h4>
                                    <ul className="space-y-1.5">
                                      {BANKS.filter((b) => b.id !== "other").map((b) => (
                                        <li key={b.id} className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2">
                                          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg text-[11px] font-bold" style={{ background: b.color, color: b.text }}>{b.short}</span>
                                          <span className="min-w-0 text-sm"><b>{b.name}</b><span className="block text-muted">“{b.appName}”</span></span>
                                        </li>
                                      ))}
                                    </ul>
                                    <p className="text-xs text-muted">Not in the list? Tap + to add more apps. You can change this later in the Shortcut.</p>
                                  </div>
                                )}
                                {part.why && <p className="rounded-xl bg-surface px-3.5 py-2.5 text-sm"><span className="font-semibold">Good to know: </span>{part.why}</p>}
                              </li>
                            ))}
                          </ol>
                        )}
                      </div>
                    );
                    const panel = current.panel === "connect" ? <ConnectPanel hasSecret={hasSecret} /> : current.panel === "add" ? <AddShortcutPanel shortcutUrl={shortcutUrl} /> : null;
                    const picture = current.parts ? null : current.image ? <GuideShot image={current.image} /> : current.panel ? null : current.mock ? <PhoneMock screen={current.mock} /> : <div aria-hidden="true" className="mx-auto grid size-24 place-items-center rounded-3xl bg-accent/10 text-accent-strong"><Smartphone size={40} /></div>;
                    // Buttons come after the words that explain them. Pictures come first, then the words about the picture.
                    return current.panel ? <>{text}{panel}{picture}</> : <>{picture}{text}</>;
                  })()}
                  <div className="flex justify-center gap-1.5" aria-hidden="true">
                    {tutorial.map((_, i) => <span key={i} className={`h-1.5 rounded-full transition-all ${i === tutorialIndex ? "w-6 bg-accent" : "w-1.5 bg-border"}`} />)}
                  </div>
                  <Nav
                    onBack={() => (tutorialIndex === 0 ? go(2) : setTutorialIndex(tutorialIndex - 1))}
                    onNext={() => (tutorialIndex >= tutorial.length - 1 ? go(4) : setTutorialIndex(tutorialIndex + 1))}
                    nextLabel={tutorialIndex >= tutorial.length - 1 ? "I have done this" : "Continue"}
                  />
                </div>
              );
            })()}
            <p className="text-center text-xs text-muted">Apple may word some screens a little differently. Pick the closest match.</p>
          </>
        )}

        {step === 4 && (
          <>
            <Confetti />
            <div className="space-y-3 text-center">
              <span className="relative mx-auto grid size-20 place-items-center rounded-full bg-good/15 text-good">
                <CheckCircle2 size={44} aria-hidden="true" />
              </span>
              <h1 id="at-title" className="text-3xl font-bold tracking-tight">You&apos;re all set!</h1>
              <p className="text-muted">Your key is in the Shortcut and the Automation is on. When one of your bank or wallet apps shows a payment alert, Aturan will note it down for you.</p>
            </div>
            <dl className="space-y-2.5 rounded-2xl border border-border bg-surface-2 p-4 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-muted">Capture</dt><dd className="text-right font-medium">{chosen.map((m) => options.find((o) => o.method.id === m)?.method.name).join(", ") || "Add by hand"}</dd></div>
            </dl>
            {chosen.length > 0 && <FirstPaymentCheck />}
            <div className="rounded-2xl border border-border bg-surface-2 p-4">
              <p className="flex items-center gap-2 font-semibold"><CloudUpload size={18} aria-hidden="true" className="text-accent-strong" /> Optional: keep a safe copy in Google Drive</p>
              <p className="mt-1 text-sm text-muted">Aturan can save every month in your own Google Drive. You can do this now or any time later in Settings.</p>
              <button type="button" onClick={async () => { await finish("/settings"); }} className={`${secondary} mt-3`}>Set up Drive backup</button>
            </div>
            <div className="space-y-2.5">
              <button type="button" onClick={() => finish()} className={primary}>Continue to dashboard</button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function Nav({ onBack, onNext, disabled, nextLabel = "Continue" }: { onBack: () => void; onNext: () => void; disabled?: boolean; nextLabel?: string }) {
  return (
    <div className="flex gap-2.5">
      <button type="button" onClick={onBack} className={`${secondary} !w-auto min-w-28`}><ArrowLeft size={16} aria-hidden="true" /> Back</button>
      <button type="button" onClick={onNext} disabled={disabled} className={primary}>{nextLabel}</button>
    </div>
  );
}
