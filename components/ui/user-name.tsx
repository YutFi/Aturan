"use client";

import { useEffect } from "react";

const NAME_KEY = "aturan-name";
const SET_KEY = "aturan-name-set";
const EVENT = "aturan-name-change";

export function readStoredName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function subscribeName(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** The person typed their own name in Settings: it wins over anything guessed from the account. */
export function setChosenName(name: string) {
  try {
    localStorage.setItem(NAME_KEY, name);
    localStorage.setItem(SET_KEY, name ? "1" : "");
  } catch { /* private mode: the greeting just won't use a name */ }
  window.dispatchEvent(new Event(EVENT));
}

/**
 * Remembers the signed-in person's name on this phone so the welcome splash can greet them before
 * anything loads. A name the person chose in Settings is never overwritten by the account's name.
 */
export function RememberName({ name }: { name: string | null }) {
  useEffect(() => {
    try {
      if (!name || localStorage.getItem(SET_KEY) === "1" || localStorage.getItem(NAME_KEY) === name) return;
      localStorage.setItem(NAME_KEY, name);
      window.dispatchEvent(new Event(EVENT));
    } catch { /* nothing to remember in private mode */ }
  }, [name]);
  return null;
}
