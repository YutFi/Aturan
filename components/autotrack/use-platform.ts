"use client";

import { useSyncExternalStore } from "react";
import { detectDevice, type Platform } from "@/lib/autotrack";

/** The phone's platform. The server render says "unknown" until the page is running on the device. */
export function usePlatform(): Platform {
  return useSyncExternalStore<Platform>(
    () => () => {},
    () => detectDevice(navigator.userAgent, navigator.maxTouchPoints).platform,
    () => "unknown",
  );
}
