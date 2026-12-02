import type { ReactNode } from "react";

export function Notice({ tone, children }: { tone: "error" | "success" | "info"; children: ReactNode }) {
  const toneClass =
    tone === "error"
      ? "border-danger/40 bg-danger/10 text-danger"
      : tone === "success"
        ? "border-accent/40 bg-accent/10 text-accent-strong"
        : "border-border bg-surface-2 text-muted";
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`rounded-xl border px-4 py-3 text-sm ${toneClass}`}>
      {children}
    </div>
  );
}
