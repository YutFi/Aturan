"use client";

import { useSyncExternalStore } from "react";

export type ThemeChoice = "dark" | "light" | "system";
const KEY = "aturan-theme";
const listeners = new Set<() => void>();

function read(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

export function applyTheme(choice: ThemeChoice) {
  const light = choice === "light" || (choice === "system" && window.matchMedia("(prefers-color-scheme: light)").matches);
  document.documentElement.dataset.theme = light ? "light" : "dark";
  document.documentElement.style.colorScheme = light ? "light" : "dark";
}

export function ThemeToggle() {
  const choice = useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    read,
    () => "system" as ThemeChoice,
  );

  function pick(next: ThemeChoice) {
    try { localStorage.setItem(KEY, next); } catch { /* private mode: the choice just won't persist */ }
    applyTheme(next);
    listeners.forEach((l) => l());
  }

  return (
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-2">
      {(["light", "dark", "system"] as const).map((t) => (
        <button
          key={t} type="button" role="radio" aria-checked={choice === t} onClick={() => pick(t)}
          className={`press h-12 rounded-xl border text-sm font-medium capitalize ${choice === t ? "border-accent bg-accent/10 text-accent-strong" : "border-border bg-surface-2 text-muted"}`}
        >
          {t}
        </button>
      ))}
    </div>
  );
}
