"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { LogoMark } from "@/components/ui/logo";
import { greetingFor } from "@/lib/greeting";
import { readStoredName, subscribeName } from "@/components/ui/user-name";

/** How long the splash stays up after the app opens. */
const SHOW_MS = 2200;
/** Coming back to the app after at least this long counts as opening it again. */
const AWAY_MS = 30_000;

const LETTERS = ["A", "t", "u", "r", "a", "n"];

/** "Good evening, Yutfi", or just "Good evening" when no name is known yet. Server render says "Welcome". */
function useGreeting(): string {
  const name = useSyncExternalStore(subscribeName, readStoredName, () => "");
  const hour = useSyncExternalStore(
    () => () => {},
    () => new Date().getHours(),
    () => -1,
  );
  if (hour < 0) return "Welcome";
  return name ? `${greetingFor(hour)}, ${name}` : greetingFor(hour);
}

/**
 * Full-screen welcome shown every time Aturan is opened, and again when you return to it after a
 * while (an installed iPhone app is often resumed, not reloaded). It is part of the server-rendered
 * page, so it covers the first paint with no flash, and a CSS fallback hides it even if scripts fail.
 */
export function Splash() {
  const [hidden, setHidden] = useState(false);
  const away = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const greeting = useGreeting();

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
      <span className="orb orb-a" />
      <span className="orb orb-b" />
      <div className="relative flex flex-col items-center gap-6 px-6 text-center">
        <div className="splash-mark relative">
          <span className="splash-ring" />
          <LogoMark size={96} animated />
        </div>
        <div className="splash-title font-[family-name:var(--font-display)]" aria-label="Aturan">
          {LETTERS.map((ch, i) => (
            <span key={i} className="letter wordmark" style={{ "--i": i } as React.CSSProperties}>{ch}</span>
          ))}
        </div>
        <div className="splash-greet text-lg font-medium" data-testid="splash-greeting">{greeting}</div>
        <div className="splash-tag -mt-3 text-sm text-muted">Your Money. Your Rules.</div>
        <div className="splash-line" />
      </div>
    </div>
  );
}
