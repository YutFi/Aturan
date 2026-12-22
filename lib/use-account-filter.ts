"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Which account card is selected. Shared by the card rail and the transaction list below it, so tapping
 * a card narrows the list straight away without another trip to the server. Empty string means "all".
 * It resets when the page is reloaded, which is what you want from a quick filter.
 */
let current = "";
const listeners = new Set<() => void>();

export function useAccountFilter(): [string, (id: string) => void] {
  const value = useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    () => current,
    () => "",
  );
  const set = useCallback((id: string) => {
    current = id;
    listeners.forEach((l) => l());
  }, []);
  return [value, set];
}
