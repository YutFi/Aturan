"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { Confirmed, StepId } from "@/lib/setup-assistant";

const EVENT = "aturan-assistant-ticks";

function read(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

/** Parses what was saved. Anything odd is treated as "nothing ticked", never as an error. */
export function parseTicks(raw: string): Confirmed {
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return {};
    const out: Confirmed = {};
    for (const id of ["shortcut", "key", "apps", "automation", "android-app"] as const) {
      if ((value as Record<string, unknown>)[id] === true) out[id] = true;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * The steps the person ticked, kept in this browser only (nothing is sent to Aturan), because a website
 * cannot see inside the Shortcuts app. Each person has their own list on their own device.
 */
export function useTicks(userId: string): { ticks: Confirmed; tick: (id: Exclude<StepId, "payment">) => void } {
  const storageKey = `aturan.assistant.v1.${userId}`;
  const raw = useSyncExternalStore(
    (notify) => {
      window.addEventListener(EVENT, notify);
      window.addEventListener("storage", notify);
      return () => { window.removeEventListener(EVENT, notify); window.removeEventListener("storage", notify); };
    },
    () => read(storageKey),
    () => "",
  );
  const ticks = useMemo(() => parseTicks(raw), [raw]);
  const tick = useCallback((id: Exclude<StepId, "payment">) => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify({ ...parseTicks(read(storageKey)), [id]: true }));
    } catch {
      /* Private browsing can refuse to save. The step simply stays unticked. */
    }
    window.dispatchEvent(new Event(EVENT));
  }, [storageKey]);
  return { ticks, tick };
}
