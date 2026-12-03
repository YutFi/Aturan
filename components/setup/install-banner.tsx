"use client";

import { Download, Smartphone } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { nowMs } from "@/lib/clock";
import { Sheet } from "@/components/ui/sheet";

const KEY = "aturan-install-later";
/** "Not now" hides the banner for this long, then it comes back until the Shortcut has been used once. */
const HIDE_MS = 6 * 60 * 60 * 1000;

const subscribe = (cb: () => void) => {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
};

function hiddenUntilNow(): boolean {
  try {
    const at = Number(localStorage.getItem(KEY));
    return Number.isFinite(at) && at > 0 && nowMs() - at < HIDE_MS;
  } catch {
    return false;
  }
}

/**
 * Shown on every page until the first message has arrived from the iPhone Shortcut. We cannot see
 * whether the Shortcut is installed, but a message arriving is proof that it is.
 */
export function InstallBanner({ url }: { url: string | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const hidden = useSyncExternalStore(subscribe, hiddenUntilNow, () => true);

  if (pathname.startsWith("/setup") || pathname.startsWith("/autotrack") || hidden || dismissed) return null;

  function later() {
    try { localStorage.setItem(KEY, String(nowMs())); } catch { /* it just comes back next time */ }
    setDismissed(true);
  }

  return (
    <>
      <div className="safe-x mx-auto w-full max-w-5xl pt-4">
        <div role="region" aria-label="Install the Shortcut" className="card anim-rise flex flex-col gap-3 border-accent/40 p-4 sm:flex-row sm:items-center">
          <span aria-hidden="true" className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent-strong">
            <Smartphone size={22} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Install the Aturan Shortcut first</p>
            <p className="text-sm text-muted">It is a small helper on your iPhone that sends your payment messages to Aturan. Without it, you have to type every expense yourself.</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setOpen(true)} className="press inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-4 font-semibold text-accent-ink hover:bg-accent-strong sm:flex-none">
              <Download size={18} aria-hidden="true" /> Install now
            </button>
            <button type="button" onClick={later} className="press h-11 rounded-xl px-3 text-sm text-muted hover:text-text">Not now</button>
          </div>
        </div>
      </div>

      <Sheet open={open} onClose={() => setOpen(false)} title="Install the Aturan Shortcut">
        <InstallSteps url={url} onGo={() => setOpen(false)} />
      </Sheet>
    </>
  );
}

/** Used in the pop-up and on the Setup page. Plain words, one thing per step. */
export function InstallSteps({ url, onGo, onSetupPage = false }: { url: string | null; onGo?: () => void; onSetupPage?: boolean }) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">This takes about two minutes. Do it on your iPhone, in the Safari app.</p>
      <ol className="space-y-3">
        {[
          ["Tap the green button below.", "The Shortcuts app opens by itself. It comes with every iPhone."],
          ["Tap “Set Up Shortcut”.", "It asks you two questions. Leave them for now, you will answer them in Step 3 below."],
          onSetupPage
            ? ["Come back to this page.", "Keep going with Step 2. Aturan shows you the two things to copy: your address and your private key."]
            : ["Go to Setup and follow the steps.", "Aturan shows you the two things to copy: your address and your private key."],
        ].map(([title, body], i) => (
          <li key={title} className="flex gap-3">
            <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-accent/15 text-sm font-semibold text-accent-strong">{i + 1}</span>
            <span className="text-sm"><strong className="block text-base font-semibold">{title}</strong><span className="text-muted">{body}</span></span>
          </li>
        ))}
      </ol>
      {url ? (
        <a href={url} rel="noopener noreferrer" className="press inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 font-semibold text-accent-ink hover:bg-accent-strong">
          <Download size={18} aria-hidden="true" /> Add Shortcut to my iPhone
        </a>
      ) : (
        <p className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">The Shortcut link has not been set up yet. Ask the person who runs Aturan to add it.</p>
      )}
      {!onSetupPage && (
        <Link href="/setup" onClick={onGo} className="press inline-flex h-12 w-full items-center justify-center rounded-xl border border-border bg-surface-2 font-medium">
          I added it. Go to Setup
        </Link>
      )}
    </div>
  );
}
