"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

/**
 * A value kept in this phone's localStorage and read with useSyncExternalStore, so the server render
 * shows `empty` and the saved value appears right after, with no hydration mismatch. Nothing leaves the device.
 */
export function useStoredJson<T extends object>(key: string, empty: T): [T, (next: T) => void] {
  const event = `stored:${key}`;
  const subscribe = useCallback((cb: () => void) => {
    window.addEventListener(event, cb);
    window.addEventListener("storage", cb);
    return () => { window.removeEventListener(event, cb); window.removeEventListener("storage", cb); };
  }, [event]);
  const raw = useSyncExternalStore(subscribe, () => { try { return localStorage.getItem(key) ?? ""; } catch { return ""; } }, () => "");
  const value = useMemo<T>(() => {
    if (!raw) return empty;
    try { return { ...empty, ...(JSON.parse(raw) as Partial<T>) }; } catch { return empty; }
  }, [raw, empty]);
  const set = useCallback((next: T) => {
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* private mode: it just won't be remembered */ }
    window.dispatchEvent(new Event(event));
  }, [key, event]);
  return [value, set];
}
