"use client";

import { useSyncExternalStore } from "react";
import { greetingFor } from "@/lib/greeting";
import { readStoredName, subscribeName } from "@/components/ui/user-name";

/** "Good evening" over the person's name. Reads the name saved on this phone; the server render says "Welcome". */
export function GreetingLine({ month }: { month: string }) {
  const name = useSyncExternalStore(subscribeName, readStoredName, () => "");
  const hour = useSyncExternalStore(() => () => {}, () => new Date().getHours(), () => -1);
  const hello = hour < 0 ? "Welcome" : greetingFor(hour);
  return (
    <div className="min-w-0">
      <p className="text-sm text-muted">{hello}{name ? "," : ""}</p>
      <p className="truncate text-[1.75rem] leading-tight font-bold tracking-tight" aria-hidden="true">{name || "Your money"}</p>
      <p className="sr-only">{month}</p>
    </div>
  );
}
