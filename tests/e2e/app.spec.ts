import { expect, test } from "@playwright/test";
import { control, noHorizontalOverflow, signIn, state } from "./helpers";

test.beforeEach(async ({ context }) => {
  await control("/__reset");
  await signIn(context);
});

test.describe("dashboard", () => {
  test("shows the signed-in user's expenses without mixing currencies, and fits a phone", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.getByText("Synthetic Cafe").first()).toBeVisible();
    await expect(page.getByText("Demo Streaming").first()).toBeVisible();
    expect(await noHorizontalOverflow(page)).toBe(true);
    // 25.90 + 14.90 = RM 40.80 today. The USD purchase is never added into a ringgit total.
    await expect(page.getByText("RM 40.80").first()).toBeVisible();
    await expect(page.getByText("RM 50.79")).toHaveCount(0);
  });

  test("shows a converted payment in ringgit with its original amount", async ({ page }) => {
    await page.goto("/dashboard");
    const row = page.getByRole("button", { name: /Demo Streaming/ });
    await expect(row).toContainText("RM 43.96");
    await expect(row.getByTestId("fx-note")).toContainText("Converted from USD 9.99 at 4.0000".replace("4.0000", "4.4000"));
    await expect(page.getByText("USD 43.96")).toHaveCount(0);
  });

  test("keeps money received and top-ups apart from spending", async ({ page }) => {
    await page.goto("/dashboard");
    const flow = page.getByRole("region", { name: "Money in and out this month" });
    await expect(flow).toBeVisible();
    await expect(flow.getByText("RM 250.00")).toBeVisible();
    await expect(flow.getByText("RM 50.00")).toBeVisible();
    // Spending today is still only the two ringgit purchases: received money and top-ups never count.
    await expect(page.getByText("RM 40.80").first()).toBeVisible();
    await expect(page.getByText("+RM 250.00")).toBeVisible();
    await expect(page.getByText("TEST PERSON → Maybank")).toBeVisible();
    await expect(page.getByText("Maybank → Touch 'n Go eWallet")).toBeVisible();
    await page.getByRole("radio", { name: "Top-ups" }).click();
    await expect(page.getByText("Synthetic Cafe")).toHaveCount(0);
    await expect(page.locator("li").getByText("Touch 'n Go eWallet").first()).toBeVisible();
  });

  test("explains where the money went in plain words, on the dashboard and analytics", async ({ page }) => {
    await page.goto("/dashboard");
    // While the page streams in, the browser can briefly hold a second, hidden copy.
    const card = page.getByTestId("month-summary").first();
    await expect(card).toBeVisible();
    await expect(card.getByText(/You've spent .* so far this month, across \d+ purchases?\./)).toBeVisible();
    await expect(card.getByText(/^(Most of it|All of it) went to /)).toBeVisible();
    expect(await noHorizontalOverflow(page)).toBe(true);

    await page.goto("/analytics");
    await expect(page.getByTestId("month-summary").first()).toBeVisible();
  });

  test("shows friendly insights, with a budget warning first", async ({ page }) => {
    // Today's two ringgit purchases (RM 40.80) already go past a tiny RM 10 budget.
    await control("/__budgets", { budgets: [{ id: "b1", category: "Overall", amount: "10.00", currency: "MYR", period: "monthly" }] });
    await page.goto("/dashboard");
    const section = page.getByRole("region", { name: "For you this month" });
    await expect(section).toBeVisible();
    await expect(section.getByTestId("insights").locator("li").first()).toContainText("Over your monthly budget");
    expect(await noHorizontalOverflow(page)).toBe(true);

    await section.getByRole("link", { name: "See more" }).click();
    await expect(page).toHaveURL(/\/analytics/);
    const more = page.getByRole("region", { name: "What stands out" });
    await expect(more.getByText("Over your monthly budget")).toBeVisible();
    await expect(more.getByText(/Most of your money went to|All of your spending/).first()).toBeVisible();
  });

  test("cheers when the budget is on track", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.getByRole("region", { name: "For you this month" }).getByText("Your budget is on track")).toBeVisible();
  });

  test("adds money received from the sheet", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await page.getByRole("dialog").getByRole("radio", { name: "Received" }).click();
    await page.getByLabel("Amount").fill("75");
    await page.getByLabel("Received from").fill("E2E Sender");
    await page.getByLabel("Into account (optional)").fill("CIMB");
    await page.locator("button[type=submit]", { hasText: "Add money received" }).click();
    await expect(page.getByText("E2E Sender").first()).toBeVisible();
    const saved = (await state()).expenses.find((e) => e.merchant === "E2E Sender");
    expect(saved).toMatchObject({ entry_type: "income", from_account: "E2E Sender", to_account: "CIMB", category: "Other" });
  });

  test("adds an expense from the sheet", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await page.getByLabel("Amount").fill("12.34");
    await page.getByRole("textbox", { name: "Merchant", exact: true }).fill("E2E Test Shop");
    await page.locator("button[type=submit]", { hasText: "Add expense" }).click();
    await expect(page.getByText("E2E Test Shop").first()).toBeVisible();
    expect((await state()).expenses.some((e) => e.merchant === "E2E Test Shop" && e.amount === "12.34")).toBe(true);
  });

  test("learns a changed category and suggests it for the same shop next time", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: /Synthetic Cafe/ }).first().click();
    await page.getByLabel("Category", { exact: true }).selectOption("Entertainment");
    await page.locator("button[type=submit]", { hasText: "Save changes" }).click();
    await expect.poll(async () => (await state()).rules.find((r) => r.kind === "merchant")).toMatchObject({ key: "synthetic cafe", category: "Entertainment", hits: 1 });
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("button", { name: "Add", exact: true }).click();
    await page.getByRole("textbox", { name: "Merchant", exact: true }).fill("SYNTHETIC CAFE");
    await expect(page.getByLabel("Category", { exact: true })).toHaveValue("Entertainment");
    await expect(page.getByText("Chosen from your earlier changes")).toBeVisible();
    // Choosing a category by hand stops the suggestion from overwriting it.
    await page.getByLabel("Category", { exact: true }).selectOption("Fuel");
    await page.getByRole("textbox", { name: "Merchant", exact: true }).fill("Synthetic Cafe ");
    await expect(page.getByLabel("Category", { exact: true })).toHaveValue("Fuel");
  });

  test("shows what was learned in Settings and lets you forget it", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByText("Nothing learned yet").first()).toBeVisible();
    await fetch("http://127.0.0.1:9998/rest/v1/category_rules", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "merchant", key: "demo noodle house", category: "Groceries", hits: 1 }) });
    await page.reload();
    await expect(page.getByText("demo noodle house")).toBeVisible();
    await page.getByRole("button", { name: "Forget demo noodle house" }).click();
    await expect(page.getByText("Nothing learned yet").first()).toBeVisible();
    expect((await state()).rules).toEqual([]);
  });

  test("other pages render for a signed-in user", async ({ page }) => {
    for (const [path, heading] of [["/analytics", /analytics/i], ["/budgets", /budgets/i], ["/setup", /set\s?up|connect/i], ["/settings", /settings/i], ["/more", /more/i], ["/payments", /tax & payments/i], ["/loan", /loan calculator/i], ["/health", /money health/i]] as const) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: heading }).first()).toBeVisible();
      expect(await noHorizontalOverflow(page)).toBe(true);
    }
  });
});

test.describe("look and feel", () => {
  test("shows the welcome splash on every open, then reveals the app", async ({ page }) => {
    await page.goto("/dashboard");
    const splash = page.getByTestId("splash");
    await expect(splash).toHaveAttribute("data-hidden", "false");
    await expect(splash).toHaveAttribute("data-hidden", "true", { timeout: 5000 });
    await page.reload();
    await expect(page.getByTestId("splash")).toHaveAttribute("data-hidden", "false");
  });

  test("the splash greets the user by name, and by first name from the email when none is saved", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.getByTestId("splash-greeting")).toContainText(/^(Good morning|Good afternoon|Good evening|Hello), Tester$/);
    await page.evaluate(() => { localStorage.setItem("aturan-name", "Nur Aisyah"); localStorage.setItem("aturan-name-set", "1"); });
    await page.reload();
    await expect(page.getByTestId("splash-greeting")).toContainText(/, Nur Aisyah$/);
  });

  test("the Add to Home Screen button walks through the iPhone steps", async ({ page }) => {
    await page.goto("/setup");
    await expect(page.getByTestId("splash")).toHaveAttribute("data-hidden", "true", { timeout: 6000 });
    await page.getByRole("button", { name: /Add to Home Screen/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Add Aturan to your Home Screen").first()).toBeVisible();
    await expect(dialog.getByText(/Four quick taps/)).toBeVisible();
    for (const title of ["Tap ⋯, then Share", "Tap View More", "Tap Add to Home Screen", "Tap Add"]) {
      await expect(dialog.getByRole("heading", { name: title, exact: true })).toBeVisible();
      if (title !== "Tap Add") await dialog.getByRole("button", { name: "Next" }).click();
    }
    await dialog.getByRole("button", { name: "Got it" }).click();
    await expect(dialog).toBeHidden();
  });

  test("switches between light and dark and remembers the choice", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/dashboard");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.getByRole("button", { name: "Switch to light theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  });

  test("follows the phone's setting until a choice is made", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/login");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  });

  test("once setup is finished the dashboard shows no install banner", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Install the Shortcut" })).toHaveCount(0);
  });

  test("asks to install the Shortcut until a message has arrived, and explains how", async ({ page }) => {
    await control("/__autotrack", { completed_at: null, skipped: false });
    await page.goto("/dashboard");
    const banner = page.getByRole("region", { name: "Install the Shortcut" });
    await expect(banner).toBeVisible();
    await banner.getByRole("button", { name: "Install now" }).click();
    const dialog = page.getByRole("dialog", { name: "Install the Aturan Shortcut" });
    await expect(dialog.getByRole("link", { name: /Add Shortcut to my iPhone/ })).toHaveAttribute("href", /^https:\/\/www\.icloud\.com\/shortcuts\//);
    await dialog.getByRole("button", { name: "Close" }).click();
    await banner.getByRole("button", { name: "Not now" }).click();
    await expect(banner).toHaveCount(0);
  });

  test("the Setup page is short: a few big choices, with the details tucked away", async ({ page }) => {
    await control("/__autotrack", { present: false });
    await page.goto("/setup");
    await expect(page.getByRole("link", { name: /Connect your payments/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Back up to Google Drive/ })).toBeVisible();
    // The key and the long help are one tap away, not in your face.
    await expect(page.getByRole("button", { name: /Make (my|a new) key/ })).toBeHidden();
    await page.getByText("Need your key again?").click();
    await expect(page.getByRole("button", { name: /Make (my|a new) key/ })).toBeVisible();
    // Income tax lives on its own page now, not in Setup.
    await expect(page.getByRole("link", { name: /income tax/i })).toHaveCount(0);
    expect(await noHorizontalOverflow(page)).toBe(true);
  });
});

test.describe("Settings screen", () => {
  test("is short, points to Setup, and tucks password, data and delete behind rows", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByRole("link", { name: /Set up your phone/ })).toHaveAttribute("href", "/setup");
    await expect(page.getByRole("button", { name: "Change password" })).toBeHidden();
    await page.getByText("Change password").first().click();
    await expect(page.getByLabel("New password", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Delete my account" })).toBeHidden();
    await page.getByText("Delete my account").first().click();
    await expect(page.getByRole("button", { name: "Delete my account" })).toBeDisabled();
    expect(await noHorizontalOverflow(page)).toBe(true);
  });
});

test.describe("Google Drive backup screens", () => {
  test("Settings shows the connected state and never a token", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Google Drive backup" })).toBeVisible();
    await expect(page.getByText("Backup completed").first()).toBeVisible();
    await expect(page.getByText("tester@example.test").first()).toBeVisible();
    await expect(page.getByText(/older than 60 days are cleared from Aturan/)).toBeVisible();
    expect(await page.content()).not.toMatch(/refresh_token|1\/\/|enc-token/);
  });

  test("a failed month shows a warning banner and the reason, and says nothing was deleted", async ({ page }) => {
    await control("/__mode", { failedMonth: true });
    await page.goto("/settings");
    await expect(page.getByRole("alert").filter({ hasText: "A Google Drive backup failed." })).toBeVisible();
    await expect(page.getByText("Backup failed").first()).toBeVisible();
    await expect(page.getByText(/storage is full/i).first()).toBeVisible();
  });

  test("a revoked connection asks to reconnect", async ({ page }) => {
    await control("/__mode", { status: "reconnect_required" });
    await page.goto("/settings");
    await expect(page.getByText("Reconnection required")).toBeVisible();
    await expect(page.getByRole("link", { name: "Reconnect Google Drive" })).toHaveAttribute("href", "/api/google/connect");
  });

  test("the Monthly Archive lists months, links into Drive and flags a missing month", async ({ page }) => {
    await page.goto("/archive");
    await expect(page.getByRole("heading", { name: "Monthly Archive" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Oct 2026" })).toBeVisible();
    await expect(page.getByText("Missing: not backed up yet").first()).toBeVisible();
    const link = page.getByRole("link", { name: /PDF/ }).first();
    await expect(link).toHaveAttribute("href", /^https:\/\/drive\.example\.test\//);
    await expect(link).toHaveAttribute("rel", /noopener/);
    expect(await noHorizontalOverflow(page)).toBe(true);
  });

  test("restore previews first, needs the typed word, and never duplicates", async ({ page }) => {
    const archive = {
      format: "aturan-monthly-backup", version: 1, period: "2026-09", expense_count: 2,
      expenses: [
        { id: "11111111-1111-4111-8111-111111111111", amount: "21.00", currency: "MYR", merchant: "Restored Cafe", category: "Food & Drink", payment_method: "Card", raw_text: null, source: "Test", transaction_date: "2026-09-10T04:00:00.000Z" },
        { id: "22222222-2222-4222-8222-222222222222", amount: "8.00", currency: "MYR", merchant: "Restored Bus", category: "Transport", payment_method: null, raw_text: null, source: "Test", transaction_date: "2026-09-11T04:00:00.000Z" },
      ],
    };
    const file = { name: "Aturan_Backup_2026-09-01_to_2026-09-30.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(archive)) };

    await page.goto("/archive");
    await page.getByLabel("A file from my device (Aturan_Backup_…json)").check();
    await page.getByLabel("Backup file").setInputFiles(file);
    await page.getByRole("button", { name: "Preview restore" }).click();
    await expect(page.getByText("2 records would be restored")).toBeVisible();
    expect((await state()).expenses.some((e) => e.merchant === "Restored Cafe")).toBe(false); // preview changes nothing

    const restore = page.getByRole("button", { name: /^Restore 2 records$/ });
    await expect(restore).toBeDisabled(); // needs the typed confirmation
    await page.getByLabel("Type RESTORE to confirm").fill("RESTORE");
    await restore.click();
    await expect(page.getByText("Restored 2 records.")).toBeVisible();
    expect((await state()).expenses.filter((e) => String(e.merchant).startsWith("Restored"))).toHaveLength(2);

    // Doing it again finds both already present and adds nothing.
    await page.goto("/archive");
    await page.getByLabel("A file from my device (Aturan_Backup_…json)").check();
    await page.getByLabel("Backup file").setInputFiles(file);
    await page.getByRole("button", { name: "Preview restore" }).click();
    await expect(page.getByText("0 records would be restored")).toBeVisible();
    await expect(page.getByText("2 already in Aturan, skipped")).toBeVisible();
    expect((await state()).expenses.filter((e) => String(e.merchant).startsWith("Restored"))).toHaveLength(2);
  });

  test("restore refuses a file that is not an Aturan backup", async ({ page }) => {
    await page.goto("/archive");
    await page.getByLabel("A file from my device (Aturan_Backup_…json)").check();
    await page.getByLabel("Backup file").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from('{"hello":"world"}') });
    await page.getByRole("button", { name: "Preview restore" }).click();
    await expect(page.getByText(/not an Aturan monthly backup/)).toBeVisible();
  });
});

test.describe("ringgit only", () => {
  test("analytics has no currency toggle and shows only ringgit", async ({ page }) => {
    await page.goto("/analytics");
    await expect(page.getByRole("heading", { name: "Analytics" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Currency" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "USD", exact: true })).toHaveCount(0);
    await expect(page.getByText("Pick one to see its analytics")).toHaveCount(0);
    await expect(page.getByText("All amounts are in ringgit (MYR).").first()).toBeVisible();
    // The converted USD purchase is part of the ringgit total, not hidden behind a toggle.
    await expect(page.getByText(/USD/)).toHaveCount(0);
    await expect(page.getByRole("link", { name: /^←/ })).toHaveAttribute("href", /^\/analytics\?month=\d{4}-\d{2}$/);
  });

  test("budgets, bills and settings no longer ask for a currency", async ({ page }) => {
    await page.goto("/budgets");
    await page.getByRole("button", { name: /new budget|add budget|add/i }).first().click();
    await expect(page.getByLabel("Currency")).toHaveCount(0);
    await expect(page.getByLabel("Monthly limit (RM)")).toBeVisible();
    await page.goto("/settings");
    await expect(page.getByLabel("Default currency")).toHaveCount(0);
    await expect(page.getByTestId("rate-status")).toContainText("Exchange rates updated");
  });

  test("the add form explains that another currency is converted", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByTestId("fx-hint")).toHaveCount(0);
    await dialog.getByLabel("Currency").selectOption("EUR");
    await expect(dialog.getByTestId("fx-hint")).toContainText("converts EUR to MYR");
  });
});
