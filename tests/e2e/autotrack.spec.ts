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

    await expect(page.getByRole("heading", { name: "Let's prepare your device." })).toBeVisible();
    await expect(page.getByText("iPhone or iPad")).toBeVisible();
    // An older iPhone cannot use the notification trigger, and the page says so.
    await page.getByLabel("iOS 26 or older").check();
    await expect(page.getByRole("button", { name: /App notification/ })).toBeDisabled();
    await page.getByLabel("iOS 27 or later").check();
    await expect(page.getByRole("button", { name: /App notification/ })).toBeEnabled();
    await page.getByRole("button", { name: /Text message/ }).click();
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page.getByRole("heading", { name: "Follow these simple steps." })).toBeVisible();
    await expect(page.getByRole("img", { name: /Illustration of an iPhone screen/ }).or(page.getByText("Add the Aturan Send Shortcut"))).toBeVisible();
    for (let i = 0; i < 12; i++) {
      const done = page.getByRole("button", { name: "I have done this" });
      if (await done.isVisible()) { await done.click(); break; }
      await page.getByRole("button", { name: "Continue", exact: true }).click();
    }

    await expect(page.getByRole("heading", { name: "Let's make sure everything works!" })).toBeVisible();
    const code = (await page.locator("code").innerText()).match(/Aturan Test ([A-Z2-9]{6})/)?.[1];
    expect(code).toBeTruthy();

    // Finishing the tutorial and pressing Check is not enough: nothing has arrived yet.
    await page.getByRole("button", { name: "I sent it, check now" }).click();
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
    expect((await state()).autotrack).toMatchObject({ banks: ["maybank"], methods: ["sms"] });
  });

  test("a manually added expense with the code does not count as a test", async ({ page }) => {
    await control("/__autotrack", { present: false });
    await page.goto("/autotrack");
    await page.getByRole("button", { name: "Get started" }).click();
    await page.getByRole("button", { name: /Maybank/ }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: /Text message/ }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    for (let i = 0; i < 12; i++) {
      const done = page.getByRole("button", { name: "I have done this" });
      if (await done.isVisible()) { await done.click(); break; }
      await page.getByRole("button", { name: "Continue", exact: true }).click();
    }
    const code = (await page.locator("code").innerText()).match(/Aturan Test ([A-Z2-9]{6})/)?.[1];
    await control("/__autotrack", {});
    const res = await fetch("http://127.0.0.1:9998/rest/v1/expenses", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ amount: "1.00", currency: "MYR", merchant: `Aturan Test ${code}`, category: "Other" }) });
    expect(res.status).toBe(201);
    await page.getByRole("button", { name: "I sent it, check now" }).click();
    await page.waitForTimeout(3500);
    await expect(page.getByText("Aturan received your test message.")).toHaveCount(0);
  });
});
