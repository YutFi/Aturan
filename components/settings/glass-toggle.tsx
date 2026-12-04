"use client";

import { useSyncExternalStore } from "react";

const KEY = "aturan-glass";
const listeners = new Set<() => void>();

/** What the person picked, or, when they have not picked, what the phone's "reduce transparency" setting implies. */
function read(): boolean {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "on") return true;
    if (v === "off") return false;
    return !window.matchMedia("(prefers-reduced-transparency: reduce)").matches;
  } catch {
    return true;
  }
}

function apply(on: boolean) {
  if (on) delete document.documentElement.dataset.glass;
  else document.documentElement.dataset.glass = "off";
}

/** Switch for the frosted-glass look. Off gives plain solid surfaces, which are also lighter on older phones. */
export function GlassToggle() {
  const on = useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    read,
    () => true,
  );

  function toggle() {
    const next = !on;
    try { localStorage.setItem(KEY, next ? "on" : "off"); } catch { /* private mode: the choice just won't persist */ }
    apply(next);
    listeners.forEach((l) => l());
  }

  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <div className="text-sm font-medium">Glass look</div>
        <p className="mt-0.5 text-xs text-muted">Frosted, see-through cards and bars. Turn it off if the app ever feels slow or hard to read.</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Glass look"
        onClick={toggle}
        className="press flex h-11 w-16 shrink-0 items-center justify-end"
      >
        <span aria-hidden="true" className={`relative block h-8 w-14 rounded-full border transition-colors ${on ? "border-accent bg-accent" : "border-border bg-surface-2"}`}>
          <span className={`absolute top-0.5 left-0.5 size-6 rounded-full bg-white shadow transition-transform duration-200 ${on ? "translate-x-6" : ""}`} />
        </span>
      </button>
    </div>
  );
}
