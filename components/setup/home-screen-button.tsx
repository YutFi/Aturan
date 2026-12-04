"use client";

import { SquarePlus, Smartphone } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { GuideShot } from "@/components/setup/guide-shot";
import { Sheet } from "@/components/ui/sheet";

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const noop = () => () => {};

/** True when Aturan already runs from the Home Screen (installed), so the button is not needed. */
function isInstalled(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
}

function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

/**
 * "Add to Home Screen". iPhone does not let any website install itself in one tap, so the button
 * opens a short picture-by-picture guide for the three taps iOS needs. On Android it also offers the
 * browser's own install prompt when there is one. It hides itself once Aturan is on the Home Screen.
 */
export function HomeScreenButton({ variant = "pill" }: { variant?: "pill" | "card" }) {
  const installed = useSyncExternalStore(noop, isInstalled, () => true);
  const ios = useSyncExternalStore(noop, isIos, () => true);
  const [open, setOpen] = useState(false);
  const [canPrompt, setCanPrompt] = useState(false);
  const prompt = useRef<InstallPrompt | null>(null);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      prompt.current = e as InstallPrompt;
      setCanPrompt(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (installed) return null;

  async function installNow() {
    const p = prompt.current;
    if (!p) return;
    await p.prompt();
    prompt.current = null;
    setCanPrompt(false);
    setOpen(false);
  }

  return (
    <>
      {variant === "card" ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="card press lift flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left hover:border-accent/60"
        >
          <span aria-hidden="true" className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent-strong"><Smartphone size={22} /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Put Aturan on your Home Screen</span>
            <span className="block text-sm text-muted">Opens like a real app, full screen, with its own icon.</span>
          </span>
          <span aria-hidden="true" className="text-muted">→</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="press inline-flex min-h-11 items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-4 text-sm font-medium text-accent-strong hover:bg-accent/15"
        >
          <SquarePlus size={17} aria-hidden="true" /> Add to Home Screen
        </button>
      )}

      <Sheet open={open} onClose={() => setOpen(false)} title="Add Aturan to your Home Screen">
        {ios ? <IosSteps /> : <OtherSteps canPrompt={canPrompt} onInstall={installNow} />}
        <button type="button" onClick={() => setOpen(false)} className="press mt-4 h-12 w-full rounded-xl border border-border text-sm font-medium">Got it</button>
      </Sheet>
    </>
  );
}

const IOS_STEPS = [
  { title: "Tap ⋯, then Share", body: "In Safari, tap the ⋯ button at the bottom right. In the menu, tap Share.", image: { src: "/guide/home-1.png", width: 700, height: 526, alt: "Safari's menu. The circled row says Share." } },
  { title: "Tap View More", body: "The share sheet opens. Tap View More, on the right, to see the full list.", image: { src: "/guide/home-2.png", width: 860, height: 327, alt: "The share sheet. The circled button says View More." } },
  { title: "Tap Add to Home Screen", body: "Look for the row called Add to Home Screen, with a square and a plus. Tap it.", image: { src: "/guide/home-3.png", width: 860, height: 533, alt: "The list of actions. The circled row says Add to Home Screen." } },
  { title: "Tap Add", body: "Leave Open as Web App switched on, then tap Add at the top right. The Aturan icon appears on your Home Screen.", image: { src: "/guide/home-4.png", width: 860, height: 620, alt: "The Add to Home Screen screen. The Add button and the Open as Web App switch are circled." } },
] as const;

/** One step per screen, with real iPhone pictures. Apple does not let a website do this for you. */
function IosSteps() {
  const [i, setI] = useState(0);
  const step = IOS_STEPS[i];
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Four quick taps, about ten seconds. Apple does not let a website do it for you.</p>
      <div key={i} className="at-step space-y-3">
        <GuideShot image={step.image} />
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-accent-strong">Step {i + 1} of {IOS_STEPS.length}</p>
          <h3 className="text-lg font-semibold">{step.title}</h3>
          <p className="text-sm text-muted">{step.body}</p>
        </div>
      </div>
      <div className="flex gap-2.5">
        {i > 0 && <button type="button" onClick={() => setI(i - 1)} className="press h-12 min-w-24 rounded-xl border border-border bg-surface-2 text-sm font-medium">Back</button>}
        {i < IOS_STEPS.length - 1 && <button type="button" onClick={() => setI(i + 1)} className="press h-12 flex-1 rounded-xl bg-accent font-semibold text-accent-ink hover:bg-accent-strong">Next</button>}
      </div>
      {i === IOS_STEPS.length - 1 && (
        <p className="rounded-xl bg-surface-2 px-4 py-3 text-xs text-muted">
          Can&apos;t see Share? If you opened this link from WhatsApp, Instagram or another app, tap its <strong className="text-text">⋯</strong> or <strong className="text-text">Open in Safari</strong> button first, then try again. After adding, open Aturan from the new icon and sign in once more. That icon keeps its own sign-in.
        </p>
      )}
    </div>
  );
}

function OtherSteps({ canPrompt, onInstall }: { canPrompt: boolean; onInstall: () => void }) {
  return (
    <div className="space-y-4 text-sm">
      {canPrompt ? (
        <>
          <p className="text-muted">Your browser can install Aturan with one tap.</p>
          <button type="button" onClick={onInstall} className="press h-12 w-full rounded-xl bg-accent font-semibold text-accent-ink">Install Aturan</button>
        </>
      ) : (
        <p className="text-muted">Open your browser menu (<strong className="text-text">⋮</strong> or the share icon) and choose <strong className="text-text">Install app</strong> or <strong className="text-text">Add to Home screen</strong>. On iPhone, use Safari.</p>
      )}
    </div>
  );
}
