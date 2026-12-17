import { expect, test } from "@playwright/test";
import { control, signIn, state } from "./helpers";

test.beforeEach(async ({ context }) => {
  await control("/__reset");
  await signIn(context);
});

test.describe("AutoTrack onboarding", () => {
  test("a first-time user is sent to onboarding, and a finished one goes straight to the dashboard", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/dashboard/);

    await control("/__autotrack", { present: false });
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/autotrack/);
    await expect(page.getByRole("heading", { name: "Your expenses, tracked effortlessly." })).toBeVisible();
    await expect(page.getByRole("progressbar", { name: "Setup progress" })).toBeVisible();
  });

  test("Skip for now saves the choice and opens the dashboard", async ({ page }) => {
    await control("/__autotrack", { present: false });
    await page.goto("/autotrack");
    await page.getByRole("button", { name: "Skip for now" }).first().click();
    await expect(page).toHaveURL(/\/dashboard/);
    expect((await state()).autotrack).toMatchObject({ skipped: true });
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("walks through every step: pick the iPhone, add the Shortcut with the key, and finish with no test", async ({ page }) => {
    await control("/__autotrack", { present: false });
    await page.goto("/autotrack");
    await page.getByRole("button", { name: "Get started" }).click();

    // There is no separate "Which apps do you use?" page: the apps are picked inside the Shortcut.
    await expect(page.getByRole("heading", { name: "Which apps do you use?" })).toHaveCount(0);
    await expect(page.getByText("Step 2 of 4")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Which iPhone do you have?" })).toBeVisible();
    // An older iPhone cannot use the notification trigger, and the page says so.
    await page.getByLabel("iOS 26 or older").check();
    await expect(page.getByText("Your iPhone needs iOS 27 or later for this.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
    // A newer one gets the notification way, the only one there is. No automations to set up.
    await page.getByLabel("iOS 27 or later").check();
    await expect(page.getByText("Catches the banner your bank app shows.")).toBeVisible();
    await expect(page.getByText(/Text message|Apple Pay/)).toHaveCount(0);
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page.getByRole("heading", { name: "Follow these steps." })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Make your key" })).toBeVisible();
    // One page adds the Shortcut, shows how to pick the apps and says to switch the Automation on.
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Set up the Shortcut" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Switch the Automation on" })).toBeVisible();
    await expect(page.getByText("“MAE or M2U ID”")).toBeVisible();
    for (let i = 0; i < 12; i++) {
      const done = page.getByRole("button", { name: "I have done this" });
      if (await done.isVisible()) { await done.click(); break; }
      await page.getByRole("button", { name: "Continue", exact: true }).click();
    }

    // There is no test step: the last "I have done this" goes straight to the finish screen.
    await expect(page.getByText(/test (payment|message)/i)).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "You're all set!" })).toBeVisible();
    await page.getByRole("button", { name: "Continue to dashboard" }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    expect((await state()).autotrack).toMatchObject({ methods: ["ios-notification"], completed_at: expect.any(String) });
  });
});

test.describe("AutoTrack connect (no pasting)", () => {
  test("makes the key, then offers a link that opens the Shortcut with it", async ({ page }) => {
    await control("/__autotrack", { present: false });
    await page.goto("/autotrack?connect=1&shortcut=https://www.icloud.com/shortcuts/bbbbbbbbbbbbbbbb");
    await page.getByRole("button", { name: "Get started" }).click();
    await page.getByLabel("iOS 27 or later").check();
    await page.getByRole("button", { name: "Continue" }).click();

    // No "Make your key" page and no pasting: one page with the new Shortcut link and a Connect part.
    await expect(page.getByRole("heading", { name: "Make your key" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Set up the Shortcut" })).toBeVisible();
    await expect(page.getByText(/paste/i)).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Add Shortcut to my iPhone" })).toHaveAttribute("href", "https://www.icloud.com/shortcuts/bbbbbbbbbbbbbbbb");
    await expect(page.getByRole("link", { name: "Connect my Shortcut" })).toHaveCount(0);

    await page.getByRole("button", { name: /Make (my|a new) key/ }).click();
    // Someone who already has a key is asked first, because the old key stops working.
    const sure = page.getByText("This makes a new one, and the old one stops working straight away.");
    if (await sure.isVisible()) await page.getByRole("button", { name: "Make a new key" }).click();
    const link = page.getByRole("link", { name: "Connect my Shortcut" });
    await expect(link).toBeVisible();
    const href = (await link.getAttribute("href")) ?? "";
    expect(href.startsWith("shortcuts://x-callback-url/run-shortcut?")).toBe(true);
    const q = new URL(href.replace("shortcuts://", "https://shortcuts.invalid/")).searchParams;
    expect(q.get("name")).toBe("Aturan");
    expect(q.get("input")).toBe("text");
    expect(q.get("text")).toMatch(/^aturan-key:.+/);
    // The key itself is never printed on the page.
    await expect(page.getByText(q.get("text")!.slice("aturan-key:".length))).toHaveCount(0);
  });

  test("without the switch, the page keeps the old paste steps", async ({ page }) => {
    await control("/__autotrack", { present: false });
    await page.goto("/autotrack");
    await page.getByRole("button", { name: "Get started" }).click();
    await page.getByLabel("iOS 27 or later").check();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "Make your key" })).toBeVisible();
  });
});

test.describe("AutoTrack dashboard card and manage page", () => {
  test("shows Set up with what was captured", async ({ page }) => {
    // A working connection is quiet: the dashboard shows no setup card at all. Status lives on Setup.
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await expect(page.getByTestId("autotrack-status")).toHaveCount(0);
    await page.goto("/setup");
    await expect(page.getByRole("link", { name: /Payments are set up/ })).toBeVisible();
  });

  test("a user who has not started sees the setup prompt", async ({ page }) => {
    await control("/__autotrack", { completed_at: null, skipped: false, verified_at: null, current_step: 1, banks: [], methods: [] });
    await page.goto("/dashboard");
    await expect(page.getByTestId("autotrack-status")).toBeVisible();
    await expect(page.getByRole("link", { name: "Set up AutoTrack" })).toBeVisible();
  });

  test("Manage saves a changed app straight away", async ({ page }) => {
    await page.goto("/autotrack/manage");
    await expect(page.getByRole("heading", { name: "Manage AutoTrack" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Maybank/ })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: /CIMB/ }).click();
    await expect(page.getByText("Saved.")).toBeVisible();
    expect((await state()).autotrack?.banks).toEqual(["maybank", "cimb"]);
    await page.getByRole("button", { name: /Maybank/ }).click();
    await expect(page.getByRole("button", { name: /Maybank/ })).toHaveAttribute("aria-pressed", "false");
    await expect.poll(async () => (await state()).autotrack?.banks).toEqual(["cimb"]);
    await expect(page.getByRole("link", { name: "Test the connection" })).toHaveCount(0);
  });

  test("Manage sends a user without a setup to the onboarding", async ({ page }) => {
    await control("/__autotrack", { present: false });
    await page.goto("/autotrack/manage");
    await expect(page).toHaveURL(/\/autotrack$/);
  });
});
