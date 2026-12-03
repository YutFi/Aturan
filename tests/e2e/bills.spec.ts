import { expect, test } from "@playwright/test";
import { control, noHorizontalOverflow, signIn, state } from "./helpers";

// Synthetic data only.
const FAKE = "http://127.0.0.1:9998";
const DAY = 86_400_000;

async function addPayment(n: number, merchant: string, amount: string, daysAgo: number) {
  await fetch(`${FAKE}/rest/v1/expenses`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      id: `00000000-0000-4000-8000-${String(700 + n).padStart(12, "0")}`, amount, currency: "MYR", merchant, category: "Bills & Utilities",
      payment_method: "Auto-Debit", source: "iOS Shortcut", transaction_date: new Date(Date.now() - daysAgo * DAY).toISOString(),
    }),
  });
}

test.beforeEach(async ({ context }) => {
  await control("/__reset");
  await signIn(context);
});

test.describe("recurring bills", () => {
  test("spots a repeating payment, and saying yes turns it into a bill with a due-soon reminder", async ({ page }) => {
    await addPayment(1, "Demo Fibre", "129.00", 61);
    await addPayment(2, "Demo Fibre", "129.00", 30);

    await page.goto("/dashboard");
    const card = page.getByRole("region", { name: "Upcoming bills" });
    await expect(card).toContainText("Demo Fibre");
    await card.getByRole("link", { name: "Check them" }).click();

    await expect(page).toHaveURL(/\/bills/);
    const suggestion = page.getByTestId("bill-suggestion");
    await expect(suggestion).toContainText("Demo Fibre");
    await expect(suggestion).toContainText("every month");
    await suggestion.getByRole("button", { name: "Yes, it's a bill" }).click();

    await expect(page.getByTestId("bill")).toContainText("Demo Fibre");
    await expect(page.getByTestId("bill-suggestion")).toHaveCount(0);
    const saved = (await state()).bills[0];
    expect(saved).toMatchObject({ name: "Demo Fibre", match_key: "demo fibre", amount: "129.00", frequency: "monthly", status: "active" });
    expect(await noHorizontalOverflow(page)).toBe(true);

    // The next one is due within a few days, so the dashboard reminds the person.
    await page.goto("/dashboard");
    await expect(page.getByRole("region", { name: "Upcoming bills" }).getByRole("status")).toContainText("Demo Fibre");
  });

  test("Not a bill hides the suggestion, and it can be brought back", async ({ page }) => {
    await addPayment(3, "Demo Kopi Club", "12.00", 60);
    await addPayment(4, "Demo Kopi Club", "12.00", 30);
    await page.goto("/bills");
    await page.getByTestId("bill-suggestion").getByRole("button", { name: "Not a bill" }).click();
    await expect(page.getByTestId("bill-suggestion")).toHaveCount(0);
    await expect(page.getByText("No bills yet")).toBeVisible();
    expect((await state()).bills[0]).toMatchObject({ status: "dismissed" });

    await page.getByText("Hidden suggestions (1)").click();
    await page.getByRole("button", { name: "Suggest again" }).click();
    await expect(page.getByTestId("bill-suggestion")).toContainText("Demo Kopi Club");
  });

  test("adds a bill by hand and marks it as paid", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("region", { name: "Upcoming bills" }).getByRole("link", { name: "Add a bill" }).click();
    const sheet = page.getByRole("dialog", { name: "Add a bill" });
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: "Add bill" }).click();
    await expect(sheet.getByText("Give the bill a name")).toBeVisible();

    await sheet.getByLabel("Name").fill("Demo Phone Plan");
    await sheet.getByLabel("Amount").fill("58");
    await sheet.getByRole("button", { name: "Add bill" }).click();
    const bill = page.getByTestId("bill");
    await expect(bill).toContainText("Demo Phone Plan");
    await expect(bill).toContainText("Due today");
    await expect(page.getByLabel("Bills each month")).toContainText("RM 58.00");

    await bill.getByRole("button", { name: "Mark as paid" }).click();
    await expect(bill).toContainText(/Due on \d{1,2} \w{3}/);
    const saved = (await state()).bills[0];
    expect(saved.next_due).not.toBe(new Date().toISOString().slice(0, 10));
  });

  test("before the database update, the dashboard hides bills and the page explains", async ({ page }) => {
    await control("/__bills", { missing: true });
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Upcoming bills" })).toHaveCount(0);
    await page.goto("/bills");
    await expect(page.getByText("Bills is almost ready")).toBeVisible();
  });
});
