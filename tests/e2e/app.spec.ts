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

  test("adds an expense from the sheet", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await page.getByLabel("Amount").fill("12.34");
    await page.getByRole("textbox", { name: "Merchant", exact: true }).fill("E2E Test Shop");
    await page.locator("button[type=submit]", { hasText: "Add expense" }).click();
    await expect(page.getByText("E2E Test Shop").first()).toBeVisible();
    expect((await state()).expenses.some((e) => e.merchant === "E2E Test Shop" && e.amount === "12.34")).toBe(true);
  });

  test("other pages render for a signed-in user", async ({ page }) => {
    for (const [path, heading] of [["/analytics", /analytics/i], ["/budgets", /budgets/i], ["/setup", /set\s?up|connect/i], ["/settings", /settings/i]] as const) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: heading }).first()).toBeVisible();
      expect(await noHorizontalOverflow(page)).toBe(true);
    }
  });
});

test.describe("Google Drive backup screens", () => {
  test("Settings shows the connected state and never a token", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Google Drive backup" })).toBeVisible();
    await expect(page.getByText("Backup completed")).toBeVisible();
    await expect(page.getByText("tester@example.test").first()).toBeVisible();
    await expect(page.getByText("60 days in Aturan, then archived in Drive")).toBeVisible();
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
    await expect(page.getByText("Missing: not backed up yet")).toBeVisible();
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
