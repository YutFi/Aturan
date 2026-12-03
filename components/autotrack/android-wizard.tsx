"use client";

import { AlertTriangle, ArrowLeft, Check, CheckCircle2, Circle, Download, Loader2, Lock, ShieldCheck, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Confetti } from "@/components/autotrack/confetti";
import { PhoneMock } from "@/components/autotrack/phone-mock";
import { LogoMark } from "@/components/ui/logo";
import { ANDROID_RELEASE, androidChecks, apkUrl, formatSize, type AndroidConnection } from "@/lib/android-release";
import { WIZARD_STEPS, type SetupRow } from "@/lib/autotrack";
import type { MockScreen } from "@/lib/autotrack-steps";
import { createClient } from "@/lib/supabase/client";

const POLL_MS = 3000;
const POLL_LIMIT = 40; // about two minutes

const primary = "press inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 font-semibold text-accent-ink hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-50";
const secondary = "press inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface-2 px-5 font-medium hover:border-accent/60";

type Verify = "idle" | "checking" | "ok" | "failed";

type Slide = { screen: MockScreen; title: string; body: string };

const INSTALL: Slide[] = [
  {
    screen: { title: "Downloads", rows: [{ label: ANDROID_RELEASE.fileName, sub: "Download complete · Open", highlight: true }] },
    title: "Open the downloaded file",
    body: "When the download finishes, tap Open (or find it in your Files app under Downloads).",
  },
  {
    screen: { title: "Install unknown apps", rows: [{ label: "Chrome", sub: "Allow from this source", highlight: true, toggle: true }] },
    title: "Allow your browser to install it",
    body: "Android may ask before installing an app from outside the Play Store. Tap Settings and turn on Allow from this source for your browser only, then go back. Don't change any other security setting.",
  },
  {
    screen: { title: "Aturan AutoTrack", rows: [{ label: "Do you want to install this app?" }, { label: "Install", highlight: true }] },
    title: "Tap Install",
    body: "If Google Play Protect warns that it doesn't know this app, that's because it comes from Aturan, not the Play Store. Choose More details, then Install anyway, only if you downloaded it from this page.",
  },
];

const ACCESS: Slide[] = [
  {
    screen: { title: "Aturan AutoTrack", rows: [{ label: "Enable Automatic Tracking" }, { label: "Enable Notification Access", highlight: true }] },
    title: "Tap Enable Notification Access",
    body: "Read the short note about what Notification Access shares first. The app then opens Android's settings.",
  },
  {
    screen: { title: "Notification read, reply & control", rows: [{ label: "Aturan AutoTrack", sub: "Allowed", highlight: true, toggle: true }, { label: "Other apps", toggle: true }] },
    title: "Turn on Aturan AutoTrack",
    body: "Find Aturan AutoTrack in the list, turn it on and confirm. Wording differs between phones; look for Notification access or Device & app notifications.",
  },
  {
    screen: { title: "App info", rows: [{ label: "Aturan AutoTrack" }, { label: "⋮  Allow restricted settings", highlight: true }] },
    title: "Greyed out? Allow restricted settings",
    body: "On Android 13 and later, apps installed from a file can be restricted. Open Settings, Apps, Aturan AutoTrack, tap the ⋮ menu and choose Allow restricted settings, then try again.",
  },
];

/**
 * Android branch of the AutoTrack wizard: download the companion app, install it, sign in,
 * turn on Notification Access, then verify with the phone's own reports. No Shortcuts.
 */
export function AndroidWizard({ userId, initial, startStep }: { userId: string; initial: SetupRow | null; startStep: number | null }) {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [step, setStep] = useState(() => startStep ?? (initial?.completed_at ? 1 : Math.min(Math.max(initial?.current_step ?? 1, 1), WIZARD_STEPS)));
  const [dir, setDir] = useState(1);
  const [slide, setSlide] = useState(0);
  const [verify, setVerify] = useState<Verify>(() => {
    if (startStep === 5) return "checking";
    return initial?.verified_at && initial.platform === "android" ? "ok" : "idle";
  });
  const [conn, setConn] = useState<AndroidConnection | null>(null);
  const [saveError, setSaveError] = useState(false);
  const polls = useRef(0);

  useEffect(() => {
    void supabase.from("autotrack_setups").upsert({ user_id: userId, platform: "android" }, { onConflict: "user_id", ignoreDuplicates: true })
      .then(({ error }) => setSaveError(Boolean(error)));
  }, [supabase, userId]);

  const save = useCallback(async (patch: Record<string, unknown>) => {
    const { error } = await supabase.from("autotrack_setups").update(patch).eq("user_id", userId);
    setSaveError(Boolean(error));
    return !error;
  }, [supabase, userId]);

  const go = useCallback((next: number) => {
    setDir(next >= step ? 1 : -1);
    setStep(next);
    setSlide(0);
    // Opening the Verify step starts the check straight away.
    if (next === 5 && verify !== "ok") {
      polls.current = 0;
      setVerify("checking");
    }
    void save({ current_step: next, platform: "android" });
  }, [save, step, verify]);

  async function skip() {
    await save({ skipped: true });
    router.push("/dashboard");
    router.refresh();
  }

  async function finish() {
    await save({ completed_at: new Date().toISOString(), current_step: WIZARD_STEPS });
    router.push("/dashboard");
    router.refresh();
  }

  function check() {
    polls.current = 0;
    setVerify("checking");
  }

  // Poll the phone's latest report. Only the app itself (signed in, through the server) can write it.
  useEffect(() => {
    if (step !== 5 || verify !== "checking") return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (stop) return;
      const { data, error } = await supabase.rpc("android_connection_status");
      if (stop) return;
      const row = (Array.isArray(data) ? data[0] : null) as AndroidConnection | null;
      setConn(row ?? null);
      if (!error && row && androidChecks(row).every((c) => c.ok)) {
        const verified = await supabase.rpc("autotrack_verify_android");
        if (!stop && verified.data === true) {
          setVerify("ok");
          return;
        }
      }
      polls.current += 1;
      if (polls.current >= POLL_LIMIT || error) {
        setVerify("failed");
        void save({ verify_failed: true });
        return;
      }
      timer = setTimeout(tick, POLL_MS);
    };
    timer = setTimeout(tick, 500);
    return () => { stop = true; clearTimeout(timer); };
  }, [step, verify, supabase, save]);

  const size = formatSize(ANDROID_RELEASE.sizeBytes);
  const checks = androidChecks(conn);
  const style = { "--dir": `${dir * 24}px` } as React.CSSProperties;

  function slides(list: Slide[], onDone: () => void, doneLabel: string) {
    const slides = list;
    const current = slides[Math.min(slide, slides.length - 1)];
    return (
      <div key={`${step}-${slide}`} className="at-step space-y-4" style={style}>
        <PhoneMock screen={current.screen} device="Android phone" />
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-accent-strong">Picture {Math.min(slide, slides.length - 1) + 1} of {slides.length}</p>
          <h2 className="text-xl font-semibold">{current.title}</h2>
          <p className="text-muted">{current.body}</p>
        </div>
        <div className="flex justify-center gap-1.5" aria-hidden="true">
          {slides.map((_, i) => <span key={i} className={`h-1.5 rounded-full transition-all ${i === slide ? "w-6 bg-accent" : "w-1.5 bg-border"}`} />)}
        </div>
        <Nav
          onBack={() => (slide === 0 ? go(step - 1) : setSlide(slide - 1))}
          onNext={() => (slide >= slides.length - 1 ? onDone() : setSlide(slide + 1))}
          nextLabel={slide >= slides.length - 1 ? doneLabel : "Next"}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-xl pb-10">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-muted" aria-live="polite">Android · Step {step} of {WIZARD_STEPS}</p>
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
            <div aria-hidden="true" className="relative mx-auto grid h-44 w-full max-w-xs place-items-center">
              <span className="orb orb-a !left-10 !top-4 !h-28 !w-28 opacity-40" />
              <div className="at-phone relative h-40 w-24 rounded-[1.6rem] p-1.5">
                <div className="grid h-full place-items-center rounded-[1.2rem] bg-surface"><LogoMark size={40} animated /></div>
              </div>
              <span className="at-float absolute bottom-4 right-10 grid size-11 place-items-center rounded-2xl bg-accent text-accent-ink shadow-lg"><Download size={20} /></span>
            </div>
            <div className="space-y-2 text-center">
              <h1 id="at-title" className="text-2xl font-bold tracking-tight">Download Aturan AutoTrack</h1>
              <p className="text-muted">A small Android app that spots payment notifications on your phone and saves them to Aturan. No Shortcuts, nothing to forward by hand.</p>
            </div>
            <dl className="grid grid-cols-2 gap-3 rounded-2xl border border-border bg-surface-2 p-4 text-sm">
              <div><dt className="text-muted">Version</dt><dd className="font-semibold">{ANDROID_RELEASE.version}{ANDROID_RELEASE.signed ? "" : " (test build)"}</dd></div>
              <div><dt className="text-muted">Size</dt><dd className="font-semibold">{size ?? "About 10 MB"}</dd></div>
              <div className="col-span-2"><dt className="text-muted">Needs</dt><dd className="font-medium">Android 8 or later</dd></div>
            </dl>
            {!ANDROID_RELEASE.signed && (
              <p className="rounded-xl bg-warning/10 px-4 py-3 text-sm text-warning">This is a test build. If you installed an earlier test build, uninstall it first.</p>
            )}
            <div className="space-y-2.5">
              <a href={apkUrl()} download className={primary} onClick={() => void save({ platform: "android" })}>
                <Download size={18} aria-hidden="true" /> Download APK
              </a>
              <button type="button" onClick={() => go(2)} className={secondary}>I&apos;ve downloaded it</button>
              <a href={ANDROID_RELEASE.releasePage} target="_blank" rel="noreferrer" className="block text-center text-xs text-muted underline">Release notes and checksum</a>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div className="space-y-1.5">
              <h1 id="at-title" className="text-2xl font-bold tracking-tight">Install the app</h1>
              <p className="text-muted">Android checks apps that don&apos;t come from the Play Store. Here&apos;s what you&apos;ll see.</p>
            </div>
            {slides(INSTALL, () => go(3), "It's installed")}
          </>
        )}

        {step === 3 && (
          <>
            <div className="space-y-1.5">
              <h1 id="at-title" className="text-2xl font-bold tracking-tight">Sign in</h1>
              <p className="text-muted">Open Aturan AutoTrack and sign in with the same email and password you use here. There&apos;s no separate account.</p>
            </div>
            <PhoneMock device="Android phone" screen={{ title: "Aturan AutoTrack", rows: [{ label: "Email", sub: "you@example.com" }, { label: "Password", sub: "••••••••" }, { label: "Sign in", highlight: true }] }} />
            <ul className="space-y-2 rounded-2xl border border-border bg-surface-2 p-4 text-sm">
              <li className="flex gap-2"><Lock size={16} className="mt-0.5 shrink-0 text-accent-strong" aria-hidden="true" /> Your sign-in is kept encrypted on the phone and you can disconnect it any time.</li>
              <li className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-accent-strong" aria-hidden="true" /> Only payment notifications are sent to Aturan. Everything else stays on your phone and is dropped straight away.</li>
            </ul>
            <Nav onBack={() => go(2)} onNext={() => go(4)} nextLabel="I'm signed in" />
          </>
        )}

        {step === 4 && (
          <>
            <div className="space-y-1.5">
              <h1 id="at-title" className="text-2xl font-bold tracking-tight">Enable Notification Access</h1>
              <p className="text-muted">This lets the app see notifications so it can pick out payments. Android shares every app&apos;s notifications, not only banking ones, which is why the app filters them on your phone.</p>
            </div>
            {slides(ACCESS, () => go(5), "Access is on")}
          </>
        )}

        {step === 5 && (
          <>
            <div className="space-y-1.5">
              <h1 id="at-title" className="text-2xl font-bold tracking-tight">Let&apos;s check the connection</h1>
              <p className="text-muted">Keep Aturan AutoTrack open on your phone for a moment. It reports in to Aturan, and we check each part below.</p>
            </div>
            <ul aria-live="polite" className="space-y-2">
              {checks.map((c) => (
                <li key={c.id} className="flex items-start gap-3 rounded-2xl border border-border bg-surface-2 p-3.5">
                  {c.ok ? <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-good" aria-hidden="true" />
                    : verify === "checking" ? <Loader2 size={20} className="mt-0.5 shrink-0 animate-spin text-accent-strong" aria-hidden="true" />
                    : <Circle size={20} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />}
                  <span className="text-sm">
                    <span className="block font-medium">{c.label}<span className="sr-only">{c.ok ? ": done" : ": not yet"}</span></span>
                    {!c.ok && verify === "failed" && <span className="block text-muted">{c.hint}</span>}
                  </span>
                </li>
              ))}
            </ul>
            {verify === "ok" && <p className="inline-flex items-center gap-2 font-semibold text-good"><CheckCircle2 size={20} aria-hidden="true" /> Your phone is connected to Aturan.</p>}
            {verify === "failed" && (
              <p className="inline-flex items-center gap-2 text-sm font-semibold text-warning"><AlertTriangle size={18} aria-hidden="true" /> Not everything is ready yet. Follow the tips above, then check again.</p>
            )}
            <div className="space-y-2.5">
              {verify === "ok" ? (
                <button type="button" onClick={() => go(6)} className={primary}>Continue</button>
              ) : (
                <button type="button" onClick={check} disabled={verify === "checking"} className={primary}>
                  {verify === "checking" ? "Checking…" : "Check again"}
                </button>
              )}
              <div className="flex gap-2.5">
                <button type="button" onClick={() => go(4)} className={secondary}><ArrowLeft size={16} aria-hidden="true" /> Back</button>
                {verify !== "ok" && <button type="button" onClick={() => go(6)} className={secondary}>Skip the check</button>}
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
                  ? "Aturan AutoTrack is tracking your payments. They'll appear on your dashboard by themselves."
                  : "We haven't seen your phone report in yet. Open Aturan AutoTrack, then run the check again from the dashboard."}
              </p>
            </div>
            <ul className="space-y-1.5 rounded-2xl border border-border bg-surface-2 p-4 text-sm text-muted">
              <li className="flex gap-2"><Smartphone size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> Keeps working with the app closed and the screen locked.</li>
              <li className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> Stops if you force-stop the app, turn off Notification Access, or your phone limits background apps. Check the app&apos;s Status screen now and then.</li>
            </ul>
            <div className="space-y-2.5">
              <button type="button" onClick={finish} className={primary}>Continue to dashboard</button>
              {verify !== "ok" && <button type="button" onClick={() => go(5)} className={secondary}>Run the check</button>}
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
