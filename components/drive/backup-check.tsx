"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { checkBackupsAction } from "@/app/(app)/settings/drive-actions";

const KEY = "aturan-backup-check";
const EVERY_MS = 6 * 60 * 60 * 1000;

/**
 * Runs the missing-month backup check when Aturan is opened, at most every 6 hours per device.
 * (Vercel's free plan only allows a daily scheduled job, so this makes sure a month is never missed.)
 * Renders nothing; failures show up in Settings and in the banner.
 */
export function BackupCheck() {
  const router = useRouter();
  useEffect(() => {
    let last = 0;
    try { last = Number(localStorage.getItem(KEY) ?? 0); } catch { /* storage blocked */ }
    if (Date.now() - last < EVERY_MS) return;
    try { localStorage.setItem(KEY, String(Date.now())); } catch { /* storage blocked */ }
    checkBackupsAction()
      .then((r) => { if (r.status === "done" && (r.backedUp > 0 || r.deleted > 0 || r.problem)) router.refresh(); })
      .catch(() => undefined);
  }, [router]);
  return null;
}
