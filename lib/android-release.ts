/**
 * The Aturan AutoTrack Android app that the AutoTrack wizard offers for download.
 * Built by .github/workflows/android.yml and published as a GitHub Release for the tag
 * android-v<version>. Update this file when a new version is released.
 */
export const ANDROID_RELEASE = {
  version: "1.0.0",
  /** false while the APK is a test build signed with a temporary key (see docs/ANDROID_APP.md). */
  signed: false,
  fileName: "aturan-autotrack-v1.0.0-test.apk",
  /** Size in bytes, or null if not known. */
  sizeBytes: 6_923_302 as number | null,
  releasePage: "https://github.com/YutFi/Aturan/releases/tag/android-v1.0.0",
} as const;

export function apkUrl(release: { version: string; fileName: string } = ANDROID_RELEASE): string {
  return `https://github.com/YutFi/Aturan/releases/download/android-v${release.version}/${release.fileName}`;
}

/** "4.2 MB", or null when unknown. */
export function formatSize(bytes: number | null): string | null {
  if (!bytes || bytes <= 0) return null;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export type AndroidConnection = {
  device_id: string;
  device_name: string | null;
  app_version: string | null;
  notification_access: boolean;
  listener_connected: boolean;
  monitoring_enabled: boolean;
  pending_count: number;
  synced_count: number;
  last_seen_at: string | null;
  last_sync_at: string | null;
};

export type AndroidCheck = { id: "signed_in" | "access" | "listener" | "backend"; label: string; ok: boolean; hint: string };

/** How recent the phone's last report must be to count as "talking to Aturan". */
export const FRESH_MS = 10 * 60 * 1000;

/** The four checks shown on the Verify step. Pure, so it is unit-tested. */
export function androidChecks(row: AndroidConnection | null, now = Date.now()): AndroidCheck[] {
  const seen = row?.last_seen_at ? Date.parse(row.last_seen_at) : NaN;
  const fresh = Number.isFinite(seen) && now - seen < FRESH_MS;
  return [
    { id: "signed_in", label: "Aturan AutoTrack is signed in", ok: Boolean(row), hint: "Open Aturan AutoTrack and sign in with this account." },
    { id: "access", label: "Notification Access is on", ok: Boolean(row?.notification_access), hint: "In the app, tap Enable Notification Access and turn on Aturan AutoTrack." },
    { id: "listener", label: "The notification listener is connected", ok: Boolean(row?.listener_connected && row?.monitoring_enabled), hint: "Make sure tracking isn't paused. If it still says not connected, turn Notification Access off and on again." },
    { id: "backend", label: "Your phone is talking to Aturan", ok: fresh, hint: "Open the app once with internet on. It reports in when it opens." },
  ];
}
