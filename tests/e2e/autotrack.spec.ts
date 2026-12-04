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

  test("walks through every step: pick apps, add the Shortcut with the key, and finish with no test", async ({ page }) => {
    await control("/__autotrack", { present: false });
    await page.goto("/autotrack");
    await page.getByRole("button", { name: "Get started" }).click();

    await expect(page.getByRole("heading", { name: "Which apps do you use?" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
    await page.getByRole("button", { name: /Maybank/ }).click();
    await expect(page.getByRole("button", { name: /Maybank/ })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Continue" }).click();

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
    // The step that asks which apps to capture from lists the apps picked on step 2.
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Choose the apps to capture from" })).toBeVisible();
    await expect(page.getByText("Look for “MAE or M2U ID”")).toBeVisible();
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
    expect((await state()).autotrack).toMatchObject({ banks: ["maybank"], methods: ["ios-notification"] });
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
