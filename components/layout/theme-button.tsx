"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { applyTheme } from "@/components/settings/theme-toggle";

const subscribe = (cb: () => void) => {
  const observer = new MutationObserver(cb);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
};

/** Quick sun/moon switch in the header. The full Light / Dark / Match phone choice stays in Settings. */
export function ThemeButton() {
  const isLight = useSyncExternalStore(subscribe, () => document.documentElement.dataset.theme === "light", () => false);

  function flip() {
    const next = isLight ? "dark" : "light";
    try { localStorage.setItem("aturan-theme", next); } catch { /* private mode: it just won't be remembered */ }
    applyTheme(next);
  }

  return (
    <button
      type="button"
      onClick={flip}
      aria-label={isLight ? "Switch to dark theme" : "Switch to light theme"}
      className="press relative inline-flex size-11 items-center justify-center rounded-xl text-muted hover:text-text"
    >
      <Sun size={19} aria-hidden="true" className={`absolute transition-all duration-500 ${isLight ? "rotate-0 scale-100 opacity-100" : "rotate-90 scale-50 opacity-0"}`} />
      <Moon size={19} aria-hidden="true" className={`absolute transition-all duration-500 ${isLight ? "-rotate-90 scale-50 opacity-0" : "rotate-0 scale-100 opacity-100"}`} />
    </button>
  );
}
