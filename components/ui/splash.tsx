"use client";

import { useEffect, useRef, useState } from "react";
import { LogoMark } from "@/components/ui/logo";

/** How long the splash stays up after the app opens. */
const SHOW_MS = 1500;
/** Coming back to the app after at least this long counts as opening it again. */
const AWAY_MS = 30_000;

/**
 * Full-screen welcome shown every time Aturan is opened, and again when you return to it after a
 * while (an installed iPhone app is often resumed, not reloaded). It is part of the server-rendered
 * page, so it covers the first paint with no flash, and a CSS fallback hides it even if scripts fail.
 */
export function Splash() {
  const [hidden, setHidden] = useState(false);
  const away = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const hideLater = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setHidden(true), SHOW_MS);
    };
    hideLater();

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        away.current = performance.now();
        return;
      }
      if (away.current !== null && performance.now() - away.current >= AWAY_MS) {
        setHidden(false);
        hideLater();
      }
      away.current = null;
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <div className="splash" data-hidden={hidden} aria-hidden="true" data-testid="splash">
      <div className="flex flex-col items-center gap-5">
        <div className="splash-mark"><LogoMark size={84} /></div>
        <div className="text-center">
          <div className="splash-word font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight">Aturan</div>
          <div className="splash-tag mt-1 text-sm text-muted">Your Money. Your Rules.</div>
        </div>
        <div className="splash-line" />
      </div>
    </div>
  );
}
