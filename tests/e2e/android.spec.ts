import { expect, test } from "@playwright/test";
import { control, signIn, state } from "./helpers";

// An Android phone's browser. Everything else (screen size, touch) stays as the iPhone project.
test.use({ userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36" });

test.beforeEach(async ({ context }) => {
  await control("/__reset");
  await control("/__android", { present: false });
  await signIn(context);
});

test.describe("AutoTrack onboarding on Android", () => {
  test("shows the Android app steps, never Shortcuts, and only says connected once the phone reports in", async ({ page }) => {
    await control("/__autotrack", { present: false });
    await page.goto("/autotrack");

    await expect(page.getByRole("heading", { name: "Download Aturan AutoTrack", exact: true })).toBeVisible();
    await expect(page.getByText(/Aturan Send|Personal Automation|iOS version|Run Immediately/)).toHaveCount(0);
    const download = page.getByRole("link", { name: "Download APK" });
    await expect(download).toHaveAttribute("href", /^https:\/\/github\.com\/YutFi\/Aturan\/releases\/download\/android-v\d+\.\d+\.\d+\/aturan-autotrack-v[\d.]+(-test)?\.apk$/);
    await page.getByRole("button", { name: "I've downloaded it" }).click();

    await expect(page.getByRole("heading", { name: "Install the app", exact: true })).toBeVisible();
    await expect(page.getByRole("img", { name: /Illustration of an Android phone screen/ })).toBeVisible();
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /Next|It's installed/ }).click();

    await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "I'm signed in" }).click();

    await expect(page.getByRole("heading", { name: "Enable Notification Access", exact: true })).toBeVisible();
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /Next|Access is on/ }).click();

    await expect(page.getByRole("heading", { name: "Let's check the connection", exact: true })).toBeVisible();
    // Phone signed in but Notification Access still off: not connected.
    await control("/__android", { device_id: "d1", device_name: "Test Phone", app_version: "1.0.0", notification_access: false, listener_connected: false, monitoring_enabled: true, pending_count: 0, synced_count: 0, last_seen_at: new Date().toISOString(), last_sync_at: null });
    await expect(page.getByText("Aturan AutoTrack is signed in: done")).toBeAttached();
    await expect(page.getByText("Notification Access is on: not yet")).toBeAttached();
    await expect(page.getByRole("button", { name: "Continue" })).toHaveCount(0);

    await control("/__android", { notification_access: true, listener_connected: true, last_seen_at: new Date().toISOString() });
    await expect(page.getByText("Your phone is connected to Aturan.")).toBeVisible({ timeout: 15_000 });
    expect((await state()).autotrack).toMatchObject({ platform: "android" });
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page.getByRole("heading", { name: "You're all set!", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Continue to dashboard" }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByTestId("autotrack-status")).toHaveText(/Connected/);
    await expect(page.getByText("Aturan AutoTrack app")).toBeVisible();
  });
});
