"use client";

import { ArrowDown, Share, SquarePlus, Smartphone } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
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

function Chip({ children }: { children: React.ReactNode }) {
  return <span className="inline-flex items-center gap-1 rounded-lg bg-surface-2 px-2 py-0.5 align-middle font-medium text-text">{children}</span>;
}

function IosSteps() {
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">iPhone needs three quick taps. Apple does not let a website do it for you. It takes about ten seconds.</p>
      <ol className="space-y-3 text-sm">
        <li className="flex gap-3">
          <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-accent/15 font-semibold text-accent-strong">1</span>
          <p>Tap the <Chip><Share size={14} aria-hidden="true" /> Share</Chip> button. It is a square with an arrow pointing up, in the bar at the bottom of Safari.</p>
        </li>
        <li className="flex gap-3">
          <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-accent/15 font-semibold text-accent-strong">2</span>
          <p>Scroll down the list and tap <Chip><SquarePlus size={14} aria-hidden="true" /> Add to Home Screen</Chip>.</p>
        </li>
        <li className="flex gap-3">
          <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-accent/15 font-semibold text-accent-strong">3</span>
          <p>Tap <Chip>Add</Chip> at the top right. The Aturan icon appears on your Home Screen.</p>
        </li>
      </ol>
      <div aria-hidden="true" className="flex items-center justify-center gap-2 rounded-xl bg-surface-2 py-3 text-sm text-muted">
        <ArrowDown size={18} className="animate-bounce text-accent-strong" /> Share is at the bottom of Safari
      </div>
      <p className="rounded-xl bg-surface-2 px-4 py-3 text-xs text-muted">
        Can&apos;t see Share? If you opened this link from WhatsApp, Instagram or another app, tap its <strong className="text-text">⋯</strong> or <strong className="text-text">Open in Safari</strong> button first, then try again. After adding, open Aturan from the new icon and sign in once more. That icon keeps its own sign-in.
      </p>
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
