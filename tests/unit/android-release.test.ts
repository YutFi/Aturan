import { describe, expect, it } from "vitest";
import { ANDROID_RELEASE, androidChecks, apkUrl, formatSize, type AndroidConnection } from "@/lib/android-release";

const row = (over: Partial<AndroidConnection> = {}): AndroidConnection => ({
  device_id: "d", device_name: "Test Phone", app_version: "1.0.0", notification_access: true, listener_connected: true,
  monitoring_enabled: true, pending_count: 0, synced_count: 0, last_seen_at: new Date(1_000_000).toISOString(), last_sync_at: null, ...over,
});

describe("android release", () => {
  it("points at the GitHub Release file for the version", () => {
    expect(apkUrl()).toBe(`https://github.com/YutFi/Aturan/releases/download/android-v${ANDROID_RELEASE.version}/${ANDROID_RELEASE.fileName}`);
    expect(ANDROID_RELEASE.fileName).toMatch(/^aturan-autotrack-v\d+\.\d+\.\d+(-test)?\.apk$/);
    expect(ANDROID_RELEASE.fileName.endsWith("-test.apk")).toBe(!ANDROID_RELEASE.signed);
  });

  it("formats sizes", () => {
    expect(formatSize(null)).toBeNull();
    expect(formatSize(500)).toBe("1 KB");
    expect(formatSize(5_400_000)).toBe("5.1 MB");
  });

  it("passes every check only when the phone reports everything working recently", () => {
    const now = 1_000_000 + 60_000;
    expect(androidChecks(row(), now).every((c) => c.ok)).toBe(true);
    expect(androidChecks(null, now).some((c) => c.ok)).toBe(false);
    expect(androidChecks(row({ notification_access: false }), now).find((c) => c.id === "access")?.ok).toBe(false);
    expect(androidChecks(row({ monitoring_enabled: false }), now).find((c) => c.id === "listener")?.ok).toBe(false);
    expect(androidChecks(row(), 1_000_000 + 11 * 60_000).find((c) => c.id === "backend")?.ok).toBe(false);
  });
});
