import { expect, test } from "@playwright/test";
import { KNOWN_SECRET, control, signIn, state } from "./helpers";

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

  test("walks through every step and only says Connected after the server really received the test message", async ({ page, request }) => {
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

    await expect(page.getByRole("heading", { name: "Let's make sure everything works!" })).toBeVisible();
    const code = decodeURIComponent(await page.getByRole("link", { name: "Send a test payment" }).getAttribute("href") ?? "").match(/Aturan Test ([A-Z2-9]{6})/)?.[1];
    expect(code).toBeTruthy();

    // One button opens the Shortcut with the test message filled in. Opening it is not enough: nothing has arrived yet.
    const testLink = page.getByRole("link", { name: "Send a test payment" });
    await expect(testLink).toHaveAttribute("href", /^shortcuts:\/\/x-callback-url\/run-shortcut\?name=Aturan&input=text&text=/);
    await testLink.evaluate((el) => el.addEventListener("click", (e) => e.preventDefault()));
    await testLink.click();
    await expect(page.getByText("Waiting for your test message")).toBeVisible();
    await page.waitForTimeout(3500);
    await expect(page.getByText("Aturan received your test message.")).toHaveCount(0);
    expect((await state()).autotrack).toMatchObject({ verified_at: null });

    // Now the Shortcut really sends it.
    const sent = await request.post("/api/ingest", {
      data: JSON.stringify({ webhook_secret: KNOWN_SECRET, raw_text: `RM1.00 spent at Aturan Test ${code} using card ending 0000.`, source: "Shortcut" }),
      headers: { "content-type": "application/json" },
    });
    expect(sent.status()).toBe(201);
    await expect(page.getByText("Aturan received your test message.")).toBeVisible({ timeout: 15_000 });
    expect((await state()).autotrack?.verified_at).toBeTruthy();

    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "You're all set!" })).toBeVisible();
    await expect(page.getByText("Connected", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Continue to dashboard" }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    expect((await state()).autotrack).toMatchObject({ banks: ["maybank"], methods: ["ios-notification"] });
  });

  test("a manually added expense with the code does not count as a test", async ({ page }) => {
    await control("/__autotrack", { present: false });
    await page.goto("/autotrack");
    await page.getByRole("button", { name: "Get started" }).click();
    await page.getByRole("button", { name: /Maybank/ }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("iOS 27 or later").check();
    await page.getByRole("button", { name: "Continue" }).click();
    for (let i = 0; i < 12; i++) {
      const done = page.getByRole("button", { name: "I have done this" });
      if (await done.isVisible()) { await done.click(); break; }
      await page.getByRole("button", { name: "Continue", exact: true }).click();
    }
    const code = decodeURIComponent(await page.getByRole("link", { name: "Send a test payment" }).getAttribute("href") ?? "").match(/Aturan Test ([A-Z2-9]{6})/)?.[1];
    await control("/__autotrack", {});
    const res = await fetch("http://127.0.0.1:9998/rest/v1/expenses", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ amount: "1.00", currency: "MYR", merchant: `Aturan Test ${code}`, category: "Other" }) });
    expect(res.status).toBe(201);
    const link = page.getByRole("link", { name: "Send a test payment" });
    await link.evaluate((el) => el.addEventListener("click", (e) => e.preventDefault()));
    await link.click();
    await page.waitForTimeout(3500);
    await expect(page.getByText("Aturan received your test message.")).toHaveCount(0);
  });
});

test.describe("AutoTrack dashboard card and manage page", () => {
  test("shows Connected with what was captured", async ({ page }) => {
    // A working connection is quiet: the dashboard shows no setup card at all. Status lives on Setup.
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await expect(page.getByTestId("autotrack-status")).toHaveCount(0);
    await page.goto("/setup");
    await expect(page.getByRole("link", { name: /Payments are connected/ })).toBeVisible();
  });

  test("shows Waiting for test until a real message arrives, and Failed when the check gave up", async ({ page }) => {
    await control("/__autotrack", { completed_at: null, skipped: false, verified_at: null, test_code: "ABCDEF", test_started_at: new Date().toISOString(), verify_failed: false });
    await page.goto("/dashboard");
    await expect(page.getByTestId("autotrack-status")).toHaveText(/Waiting/);
    await expect(page.getByText("Nothing is marked as connected until Aturan has really received it.").first()).toBeVisible();

    await control("/__autotrack", { verify_failed: true });
    await page.goto("/dashboard");
    await expect(page.getByTestId("autotrack-status")).toHaveText(/Connection failed/);
    await expect(page.getByText("The last test message did not arrive.")).toBeVisible();
    await page.getByRole("link", { name: "Fix the connection" }).click();
    await expect(page).toHaveURL(/\/autotrack\?step=5/);
  });

  test("a user who has not started sees the setup prompt", async ({ page }) => {
    await control("/__autotrack", { completed_at: null, skipped: false, verified_at: null, test_code: null, test_started_at: null, current_step: 1, banks: [], methods: [] });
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
    await page.getByRole("link", { name: "Test the connection" }).click();
    await expect(page).toHaveURL(/\/autotrack\?step=5/);
  });

  test("Manage sends a user without a setup to the onboarding", async ({ page }) => {
    await control("/__autotrack", { present: false });
    await page.goto("/autotrack/manage");
    await expect(page).toHaveURL(/\/autotrack$/);
  });
});
