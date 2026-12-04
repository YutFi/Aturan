import Link from "next/link";
import { CheckCircle2, CircleAlert, CircleDashed, Hourglass, Sparkles } from "lucide-react";
import { METHODS, STATUS_LABEL, bankNames, computeStatus, describeCapture, type SetupRow, type SetupStatus } from "@/lib/autotrack";

const TONE: Record<SetupStatus, { chip: string; icon: typeof CheckCircle2 }> = {
  not_configured: { chip: "bg-surface-2 text-muted", icon: CircleDashed },
  in_progress: { chip: "bg-accent/15 text-accent-strong", icon: Sparkles },
  waiting: { chip: "bg-warning/15 text-warning", icon: Hourglass },
  connected: { chip: "bg-good/15 text-good", icon: CheckCircle2 },
  failed: { chip: "bg-danger/15 text-danger", icon: CircleAlert },
};

const PRIMARY: Record<SetupStatus, { label: string; href: string }> = {
  not_configured: { label: "Set up AutoTrack", href: "/autotrack" },
  in_progress: { label: "Continue setup", href: "/autotrack" },
  waiting: { label: "Run the test", href: "/autotrack?step=5" },
  failed: { label: "Fix the connection", href: "/autotrack?step=5" },
  connected: { label: "Test again", href: "/autotrack?step=5" },
};

const btn = "press inline-flex h-11 items-center justify-center rounded-xl px-4 text-sm font-semibold";

export type CaptureStats = { count: number; lastAt: string | null } | null;

/** Dashboard summary of AutoTrack: the honest connection status, what is connected and what has been captured. */
export function AutoTrackCard({ row, stats, timeZone }: { row: SetupRow | null; stats: CaptureStats; timeZone: string }) {
  const status = computeStatus(row);
  const { chip, icon: Icon } = TONE[status];
  const primary = PRIMARY[status];
  const banks = bankNames(row?.banks ?? []);
  const android = row?.platform === "android";
  const methods = android ? ["Aturan AutoTrack app"] : (row?.methods ?? []).map((id) => METHODS.find((m) => m.id === id)?.name).filter(Boolean);
  const last = describeCapture(stats?.lastAt, timeZone);

  return (
    <section className="card p-4 sm:p-5" aria-labelledby="autotrack-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="autotrack-title" className="text-base font-semibold">AutoTrack</h2>
        <span data-testid="autotrack-status" className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${chip}`}>
          <Icon size={14} aria-hidden="true" /> {STATUS_LABEL[status]}
        </span>
      </div>

      {status === "not_configured" || status === "in_progress" ? (
        <p className="mt-2 text-sm text-muted">Let Aturan read your payment messages for you. Setup takes a few minutes and you can stop any time.</p>
      ) : (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
          <div><dt className="text-muted">Apps</dt><dd className="font-medium">{banks.join(", ") || "None picked"}</dd></div>
          <div><dt className="text-muted">Capture</dt><dd className="font-medium">{methods.join(", ") || "Add by hand"}</dd></div>
          <div><dt className="text-muted">Last captured</dt><dd className="font-medium">{last ?? "Nothing yet"}</dd></div>
          <div><dt className="text-muted">Captured automatically</dt><dd className="font-medium">{stats ? stats.count : "—"}</dd></div>
        </dl>
      )}

      {status === "waiting" && <p className="mt-3 text-sm text-muted">We are waiting for your test message. Nothing is marked as connected until Aturan has really received it.</p>}
      {status === "failed" && <p role="alert" className="mt-3 text-sm text-danger">The last test message did not arrive. Check the tips below, then run the test again.</p>}

      <div className="mt-4 flex flex-wrap gap-2">
        <Link href={primary.href} className={`${btn} bg-accent text-accent-ink hover:bg-accent-strong`}>{primary.label}</Link>
        {row && <Link href="/autotrack/manage" className={`${btn} border border-border bg-surface-2 hover:border-accent/60`}>Manage</Link>}
      </div>

      {(status === "failed" || status === "waiting" || status === "connected") && (
        <details className="mt-3 rounded-xl bg-surface-2 px-4 py-2 text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium">Troubleshooting</summary>
          {android ? (
            <ul className="list-disc space-y-1.5 pb-3 pl-5 text-muted">
              <li>Open Aturan AutoTrack on your phone and check its Status screen says Tracking payments.</li>
              <li>Check Notification Access is still on for Aturan AutoTrack, and tracking isn&apos;t paused.</li>
              <li>If payments go missing, let the app run without battery limits (the app has a shortcut).</li>
              <li>Check your phone has internet. Payments wait on the phone until it does.</li>
            </ul>
          ) : (
          <ul className="list-disc space-y-1.5 pb-3 pl-5 text-muted">
            <li>Open Setup and check your private key is pasted into the Shortcut.</li>
            <li>Open the <b className="text-text">Aturan</b> Shortcut and check your bank apps are listed under “When I receive a notification from”.</li>
            <li>Check your phone has internet. A message cannot be sent without it.</li>
            <li>Check Notifications are on for your bank app in iPhone Settings, so the alert is shown.</li>
          </ul>
          )}
        </details>
      )}
    </section>
  );
}
