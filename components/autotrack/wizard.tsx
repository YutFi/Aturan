"use client";

import { AlertTriangle, ArrowLeft, Check, CheckCircle2, CloudUpload, Copy, Loader2, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AndroidWizard } from "@/components/autotrack/android-wizard";
import { usePlatform } from "@/components/autotrack/use-platform";
import { Confetti } from "@/components/autotrack/confetti";
import { Hero } from "@/components/autotrack/hero";
import { PhoneMock } from "@/components/autotrack/phone-mock";
import { GuideShot } from "@/components/setup/guide-shot";
import { KeyPanel } from "@/components/setup/key-panel";
import {
  BANKS, BANK_IDS, METHOD_IDS, WIZARD_STEPS, availableMethods, bankNames, cleanIds, computeStatus, iosChoiceFromStored, makeTestCode,
  testMessage, testShortcutUrl, STATUS_LABEL, type IosVersionChoice, type MethodId, type SetupRow,
} from "@/lib/autotrack";
import { TUTORIALS } from "@/lib/autotrack-steps";
import { createClient } from "@/lib/supabase/client";

const POLL_MS = 3000;
const POLL_LIMIT = 40; // about two minutes

type Verify = "idle" | "checking" | "ok" | "failed";

const primary = "press inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 font-semibold text-accent-ink hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-50";
const secondary = "press inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface-2 px-5 font-medium hover:border-accent/60";

export function AutoTrackWizard({ userId, initial, startStep = null, hasSecret = false, shortcutUrl = null }: { userId: string; initial: SetupRow | null; startStep?: number | null; hasSecret?: boolean; shortcutUrl?: string | null }) {
  const router = useRouter();
  const [supabase] = useState(() => createClient());

  const [step, setStep] = useState(() => startStep ?? (initial?.completed_at ? 2 : Math.min(Math.max(initial?.current_step ?? 1, 1), WIZARD_STEPS)));
  const [dir, setDir] = useState(1);
  const [banks, setBanks] = useState<string[]>(() => cleanIds(initial?.banks, BANK_IDS));
  const [methods, setMethods] = useState<MethodId[]>(() => cleanIds(initial?.methods, METHOD_IDS) as MethodId[]);
  const [iosVersion, setIosVersion] = useState<IosVersionChoice>(iosChoiceFromStored(initial?.os_version));
  const [tutorialMethod, setTutorialMethod] = useState<MethodId | null>(null);
  const [tutorialIndex, setTutorialIndex] = useState(0);
  // Opening the test on purpose (re-test) always starts with a fresh message and a fresh result.
  const retest = startStep === 5;
  const [code, setCode] = useState<string | null>(retest ? null : (initial?.test_code ?? null));
  const [verify, setVerify] = useState<Verify>(retest ? "idle" : initial?.verified_at ? "ok" : initial?.verify_failed ? "failed" : "idle");
  const [verifiedAt, setVerifiedAt] = useState<string | null>(initial?.verified_at ?? null);
  const [copied, setCopied] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const polls = useRef(0);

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
  const chosen = methods.filter((m) => options.find((o) => o.method.id === m)?.available);
  const activeMethod: MethodId | null = tutorialMethod && chosen.includes(tutorialMethod) ? tutorialMethod : (chosen[0] ?? null);
  const tutorial = activeMethod ? TUTORIALS[activeMethod] : [];

  async function skip() {
    await save({ skipped: true });
    router.push("/dashboard");
    router.refresh();
  }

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

  // Make the test message. The clock starts now, so only a message sent after this counts.
  function prepareTest() {
    const nextCode = code ?? makeTestCode();
    setCode(nextCode);
    if (verify !== "ok") setVerify("idle");
    void save({ test_code: nextCode, test_started_at: new Date().toISOString(), verify_failed: false, platform });
  }

  function check() {
    polls.current = 0;
    setVerify("checking");
    void save({ verify_failed: false });
  }

  // Ask the server, every few seconds, whether a message with this code has really been saved.
  useEffect(() => {
    if (step !== 5 || verify !== "checking" || !code) return;
    let stop = false;
    const tick = async () => {
      if (stop) return;
      const { data, error } = await supabase.rpc("autotrack_verify", { p_code: code });
      if (stop) return;
      if (!error && data === true) {
        setVerify("ok");
        setVerifiedAt(new Date().toISOString());
        return;
      }
      polls.current += 1;
      if (polls.current >= POLL_LIMIT || error) {
        setVerify("failed");
        void save({ verify_failed: true });
        return;
      }
      timer = setTimeout(tick, POLL_MS);
    };
    let timer = setTimeout(tick, 1500);
    return () => { stop = true; clearTimeout(timer); };
  }, [step, verify, code, supabase, save]);

  async function finish(to = "/dashboard") {
    await save({ completed_at: new Date().toISOString(), current_step: WIZARD_STEPS });
    router.push(to);
    router.refresh();
  }

  // The test button opens the Shortcut with the message already filled in, then returns here.
  const origin = useSyncExternalStore(() => () => {}, () => window.location.origin, () => "");
  useEffect(() => {
    // Only on first load: coming back from the Shortcuts app starts the check by itself.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (step === 5 && code && verify === "idle" && new URLSearchParams(window.location.search).has("tested")) check();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function copyMessage() {
    if (!code) return;
    try { await navigator.clipboard.writeText(testMessage(code)); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the text is also on screen */ }
  }

  const summary = computeStatus({
    current_step: step, skipped: false, completed_at: null, banks, methods, platform, os_version: null,
    test_code: code, test_started_at: code ? "x" : null, verify_failed: verify === "failed", verified_at: verifiedAt,
  });
  const style = { "--dir": `${dir * 24}px` } as React.CSSProperties;

  // Android uses the Aturan AutoTrack app instead of Shortcuts; it has its own six steps.
  if (platform === "android") return <AndroidWizard userId={userId} initial={initial} startStep={startStep} />;

  return (
    <div className="mx-auto w-full max-w-xl pb-10">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-muted" aria-live="polite">Step {step} of {WIZARD_STEPS}{step === 4 && tutorial.length > 0 ? ` · part ${Math.min(tutorialIndex, tutorial.length - 1) + 1} of ${tutorial.length}` : ""}</p>
          <div role="progressbar" aria-valuemin={1} aria-valuemax={WIZARD_STEPS} aria-valuenow={step} aria-label="Setup progress" className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${(step / WIZARD_STEPS) * 100}%`, background: "var(--grad)" }} />
          </div>
        </div>
        {step < 6 && <button type="button" onClick={skip} className="press h-11 shrink-0 rounded-xl px-3 text-sm text-muted hover:text-text">Skip for now</button>}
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
              <h1 id="at-title" className="text-2xl font-bold tracking-tight">Which apps do you use?</h1>
              <p className="text-muted">Tap every bank or wallet you pay with. You can change this later.</p>
            </div>
            <ul className="grid grid-cols-2 gap-2.5">
              {BANKS.map((bank) => {
                const on = banks.includes(bank.id);
                return (
                  <li key={bank.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleBank(bank.id)}
                      className={`press relative flex min-h-16 w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left ${on ? "border-accent bg-accent/10" : "border-border bg-surface-2 hover:border-accent/60"}`}
                    >
                      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl text-xs font-bold" style={{ background: bank.color, color: bank.text }}>{bank.short}</span>
                      <span className="min-w-0 text-sm font-medium leading-tight">{bank.name}</span>
                      {on && <span aria-hidden="true" className="absolute right-2 top-2 grid size-5 place-items-center rounded-full bg-accent text-accent-ink"><Check size={12} /></span>}
                    </button>
                  </li>
                );
              })}
            </ul>
            <Nav onBack={() => go(1)} onNext={() => go(3)} disabled={banks.length === 0} />
          </>
        )}

        {step === 3 && (
          <>
            <div className="space-y-1.5">
              <h1 id="at-title" className="text-2xl font-bold tracking-tight">Which iPhone do you have?</h1>
              <p className="text-muted">Newer iPhones can read bank notifications directly. Older ones use text messages or email.</p>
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
            {(() => {
              const best = options.find((o) => o.recommended && o.available);
              const rest = options.filter((o) => o !== best);
              const card = ({ method, available, note }: (typeof options)[number]) => {
                const on = methods.includes(method.id) && available;
                return (
                  <li key={method.id}>
                    <button
                      type="button"
                      disabled={!available}
                      aria-pressed={on}
                      onClick={() => toggleMethod(method.id)}
                      className={`press w-full rounded-2xl border p-4 text-left ${on ? "border-accent bg-accent/10" : "border-border bg-surface-2"} ${available ? "hover:border-accent/60" : "cursor-not-allowed opacity-60"}`}
                    >
                      <span className="block font-medium">{method.name}</span>
                      <span className="mt-0.5 block text-sm text-muted">{method.blurb}</span>
                      {!available && <span className="mt-1 block text-xs text-warning">{note}</span>}
                    </button>
                  </li>
                );
              };
              return (
                <div className="space-y-3">
                  {best && (
                    <div className="space-y-2">
                      <h2 className="text-sm font-semibold">Best for you</h2>
                      <ul>{card(best)}</ul>
                    </div>
                  )}
                  {best ? (
                    <details className="rounded-2xl border border-border px-4 py-1">
                      <summary className="flex min-h-12 cursor-pointer items-center text-sm font-medium">Use a different way instead</summary>
                      <ul className="space-y-2 pb-3">{rest.map(card)}</ul>
                    </details>
                  ) : (
                    <div className="space-y-2">
                      <h2 className="text-sm font-semibold">Choose how to catch your payments</h2>
                      <ul className="space-y-2">{rest.map(card)}</ul>
                    </div>
                  )}
                </div>
              );
            })()}
            <Nav onBack={() => go(2)} onNext={() => { setTutorialIndex(0); setTutorialMethod(chosen[0] ?? null); go(4); }} disabled={chosen.length === 0} />
          </>
        )}

        {step === 4 && activeMethod && tutorial.length > 0 && (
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
                      </div>
                    );
                    const panel = current.panel && <KeyPanel panel={current.panel} hasSecret={hasSecret} shortcutUrl={shortcutUrl} />;
                    const picture = current.image ? <GuideShot image={current.image} /> : current.panel ? null : current.mock ? <PhoneMock screen={current.mock} /> : <div aria-hidden="true" className="mx-auto grid size-24 place-items-center rounded-3xl bg-accent/10 text-accent-strong"><Smartphone size={40} /></div>;
                    // Buttons come after the words that explain them. Pictures come first, then the words about the picture.
                    return current.panel ? <>{text}{panel}{picture}</> : <>{picture}{text}</>;
                  })()}
                  <div className="flex justify-center gap-1.5" aria-hidden="true">
                    {tutorial.map((_, i) => <span key={i} className={`h-1.5 rounded-full transition-all ${i === tutorialIndex ? "w-6 bg-accent" : "w-1.5 bg-border"}`} />)}
                  </div>
                  <Nav
                    onBack={() => (tutorialIndex === 0 ? go(3) : setTutorialIndex(tutorialIndex - 1))}
                    onNext={() => (tutorialIndex >= tutorial.length - 1 ? (prepareTest(), go(5)) : setTutorialIndex(tutorialIndex + 1))}
                    nextLabel={tutorialIndex >= tutorial.length - 1 ? "I have done this" : "Continue"}
                  />
                </div>
              );
            })()}
            <p className="text-center text-xs text-muted">Apple may word some screens a little differently. Pick the closest match.</p>
          </>
        )}

        {step === 5 && (
          <>
            <div className="space-y-1.5">
              <h1 id="at-title" className="text-2xl font-bold tracking-tight">Let&apos;s make sure everything works!</h1>
              <p className="text-muted">Tap the button once. Aturan sends itself a made-up RM 1.00 payment and checks that it arrived.</p>
            </div>

            {!code && <button type="button" onClick={prepareTest} className={primary}>Get my test ready</button>}
            {code && verify !== "ok" && (
              <a
                href={testShortcutUrl(code, origin)}
                onClick={check}
                aria-disabled={verify === "checking"}
                className={`${primary} ${verify === "checking" ? "pointer-events-none opacity-70" : ""}`}
              >
                {verify === "checking" ? "Sending…" : verify === "failed" ? "Send the test again" : "Send a test payment"}
              </a>
            )}

            <div aria-live="polite" className="rounded-2xl border border-border bg-surface-2 p-4 text-center">
              {verify === "idle" && <p className="text-sm text-muted">Your iPhone will flash the Shortcuts app for a second, then come back here.</p>}
              {verify === "checking" && (
                <p className="inline-flex items-center gap-2 text-sm"><Loader2 size={18} className="animate-spin text-accent-strong" aria-hidden="true" /> Waiting for your test message…</p>
              )}
              {verify === "ok" && <p className="inline-flex items-center gap-2 font-semibold text-good"><CheckCircle2 size={20} aria-hidden="true" /> Aturan received your test message.</p>}
              {verify === "failed" && (
                <div className="space-y-2 text-left">
                  <p className="inline-flex items-center gap-2 font-semibold text-warning"><AlertTriangle size={18} aria-hidden="true" /> We did not receive it yet.</p>
                  <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
                    <li>Check the Shortcut is called <b className="text-text">Aturan</b>.</li>
                    <li>Go back to step 4 and check your key is pasted into the Shortcut.</li>
                    <li>Check your phone has internet, then tap the button again.</li>
                  </ul>
                </div>
              )}
            </div>

            {code && verify !== "ok" && (
              <details className="rounded-2xl border border-border bg-surface-2 px-4 py-2 text-sm">
                <summary className="flex min-h-11 cursor-pointer items-center font-medium">The button did not open Shortcuts?</summary>
                <div className="space-y-2 pb-3 text-muted">
                  <p>Copy the test message, paste it into any note, select the text, tap Share and choose <b className="text-text">Aturan</b>.</p>
                  <div className="flex items-center gap-2 rounded-xl border border-border bg-surface p-3">
                    <code className="min-w-0 flex-1 break-words text-xs">{testMessage(code)}</code>
                    <button type="button" onClick={copyMessage} aria-label="Copy the test message" className="press inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-ink">
                      {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
                    </button>
                  </div>
                  <button type="button" onClick={check} disabled={verify === "checking"} className={secondary}>I sent it, check now</button>
                </div>
              </details>
            )}

            <div className="space-y-2.5">
              {verify === "ok" && <button type="button" onClick={() => go(6)} className={primary}>Continue</button>}
              <div className="flex gap-2.5">
                <button type="button" onClick={() => go(4)} className={secondary}><ArrowLeft size={16} aria-hidden="true" /> Back</button>
                {verify !== "ok" && <button type="button" onClick={() => go(6)} className={secondary}>Skip the test</button>}
              </div>
            </div>
          </>
        )}

        {step === 6 && (
          <>
            {verify === "ok" && <Confetti />}
            <div className="space-y-3 text-center">
              <span className={`relative mx-auto grid size-20 place-items-center rounded-full ${verify === "ok" ? "bg-good/15 text-good" : "bg-warning/15 text-warning"}`}>
                {verify === "ok" && <span aria-hidden="true" className="at-ping absolute inset-0 rounded-full border-2 border-good" />}
                {verify === "ok" ? <CheckCircle2 size={44} aria-hidden="true" /> : <AlertTriangle size={40} aria-hidden="true" />}
              </span>
              <h1 id="at-title" className="text-3xl font-bold tracking-tight">{verify === "ok" ? "You're all set!" : "Almost there"}</h1>
              <p className="text-muted">
                {verify === "ok"
                  ? "Your AutoTrack setup is complete. Let's make managing your money easier."
                  : "Your choices are saved, but we have not seen a test message yet. You can verify it any time from the dashboard."}
              </p>
            </div>
            <dl className="space-y-2.5 rounded-2xl border border-border bg-surface-2 p-4 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-muted">Status</dt><dd className="font-semibold">{STATUS_LABEL[summary]}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">Apps</dt><dd className="text-right font-medium">{bankNames(banks).join(", ") || "None picked"}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">Capture</dt><dd className="text-right font-medium">{chosen.map((m) => options.find((o) => o.method.id === m)?.method.name).join(", ") || "Add by hand"}</dd></div>
            </dl>
            <div className="rounded-2xl border border-border bg-surface-2 p-4">
              <p className="flex items-center gap-2 font-semibold"><CloudUpload size={18} aria-hidden="true" className="text-accent-strong" /> Optional: keep a safe copy in Google Drive</p>
              <p className="mt-1 text-sm text-muted">Aturan can save every month in your own Google Drive. You can do this now or any time later in Settings.</p>
              <button type="button" onClick={async () => { await finish("/settings"); }} className={`${secondary} mt-3`}>Set up Drive backup</button>
            </div>
            <div className="space-y-2.5">
              <button type="button" onClick={() => finish()} className={primary}>Continue to dashboard</button>
              {verify !== "ok" && <button type="button" onClick={() => go(5)} className={secondary}>Run the test</button>}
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
