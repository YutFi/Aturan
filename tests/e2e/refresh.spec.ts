import { expect, test } from "@playwright/test";
import { control, noHorizontalOverflow, signIn, state } from "./helpers";

test.beforeEach(async ({ context }) => {
  await control("/__reset");
  await signIn(context);
});

const DAY = 86_400_000;
const at = (daysAgo: number) => new Date(Date.now() - daysAgo * DAY - 3_600_000).toISOString();
const entry = (n: number, amount: string, merchant: string, over: Record<string, unknown> = {}) => ({
  id: `00000000-0000-4000-8000-${String(900 + n).padStart(12, "0")}`, amount, currency: "MYR", merchant, category: "Food & Drink",
  payment_method: "Card", source: "iOS Shortcut", transaction_date: at(0), entry_type: "expense", from_account: null, to_account: null, ...over,
});

test.describe("new look", () => {
  test("the tab bar has a + in the middle and a More tab, and fits a phone", async ({ page }) => {
    await page.goto("/dashboard");
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link", { name: "Home" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Analytics" })).toBeVisible();
    await expect(nav.getByRole("button", { name: "New transaction" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Budgets" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "More" })).toBeVisible();
    expect(await noHorizontalOverflow(page)).toBe(true);
  });

  test("the + adds an expense from any page", async ({ page }) => {
    await page.goto("/more");
    await page.getByRole("button", { name: "New transaction" }).click();
    await page.getByLabel("Amount").fill("7.50");
    await page.getByRole("textbox", { name: "Merchant", exact: true }).fill("Plus Button Cafe");
    await page.locator("button[type=submit]", { hasText: "Add expense" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    expect((await state()).expenses.some((e) => e.merchant === "Plus Button Cafe" && e.amount === "7.50")).toBe(true);
  });

  test("More lists the tools and the app pages", async ({ page }) => {
    await page.goto("/more");
    await expect(page.getByRole("heading", { name: "More", level: 1 })).toBeVisible();
    for (const name of [/Money health/, /Income tax/, /Loan calculator/, /Bills and subscriptions/, /Connect your payments/, /Settings/]) {
      await expect(page.getByRole("link", { name })).toBeVisible();
    }
    await page.getByRole("link", { name: /Settings/ }).click();
    await expect(page).toHaveURL(/\/settings/);
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "More" })).toHaveAttribute("aria-current", "page");
  });

  test("shows this month as a hero card with budget, today and the top category", async ({ page }) => {
    await page.goto("/dashboard");
    const hero = page.getByRole("region", { name: "This month", exact: true });
    await expect(hero).toContainText("Spent this month");
    await expect(hero).toContainText("RM 40.80");
    await expect(page.getByRole("progressbar", { name: "Overall budget used" })).toBeVisible();
  });

  test("the quick actions open the tools", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("navigation", { name: "Quick actions" }).getByRole("link", { name: "Income tax" }).click();
    await expect(page).toHaveURL(/\/tax/);
  });
});

test.describe("account cards", () => {
  test.beforeEach(async () => {
    await control("/__expenses", {
      expenses: [
        entry(1, "100.00", "Maybank Spend", { from_account: "Maybank" }),
        entry(2, "40.00", "CIMB Spend", { from_account: "CIMB" }),
        entry(3, "12.00", "Loose Spend", { payment_method: "Card" }),
        entry(4, "500.00", "Pay Day", { entry_type: "income", from_account: "TEST EMPLOYER", to_account: "Maybank", payment_method: null }),
      ],
    });
  });

  test("one card per bank, filled in from the payments, with the whole month first", async ({ page }) => {
    await page.goto("/dashboard");
    const rail = page.getByRole("region", { name: "Your accounts" });
    await expect(rail.getByRole("button", { name: /^Maybank: spent RM 100.00/ })).toBeVisible();
    await expect(rail.getByRole("button", { name: /^CIMB: spent RM 40.00/ })).toBeVisible();
    await expect(rail.getByRole("button", { name: /^Other payments: spent RM 12.00/ })).toBeAttached();
    await expect(rail.getByText("RM 500.00").first()).toBeAttached();
  });

  test("tapping a card shows only that account's transactions, and tapping again shows all", async ({ page }) => {
    await page.goto("/dashboard");
    const list = page.getByRole("region", { name: "Transactions" });
    await expect(list.getByText("Loose Spend")).toBeVisible();
    await page.getByRole("button", { name: /^CIMB: spent/ }).click();
    await expect(page.getByRole("status").filter({ hasText: "Showing only" })).toContainText("CIMB");
    await expect(list.getByText("CIMB Spend")).toBeVisible();
    await expect(list.getByText("Maybank Spend")).toHaveCount(0);
    await expect(list.getByText("Loose Spend")).toHaveCount(0);
    await page.getByRole("button", { name: "Show all", exact: true }).click();
    await expect(list.getByText("Maybank Spend")).toBeVisible();
  });
});

test.describe("tools", () => {
  test("income tax: works out tax from income and reliefs, and remembers it on this phone", async ({ page }) => {
    await page.goto("/tax");
    await expect(page.getByTestId("tax-payable")).toHaveText("RM 0.00");
    await page.getByLabel("Total income for the year").fill("100000");
    // 100,000 - 9,000 = 91,000 chargeable: 9,400 on the first 100,000 band minus the part above 91,000 => 3,700 + 21,000 x 19% = 7,690
    await expect(page.getByTestId("tax-payable")).toHaveText("RM 7,690.00");
    await page.locator("summary", { hasText: "Reliefs" }).click();
    await page.getByLabel("Lifestyle (books, phone, internet, courses)").fill("9999");
    // Lifestyle stops at RM2,500: chargeable 88,500 => 3,700 + 18,500 x 19% = 7,215
    await expect(page.getByTestId("tax-payable")).toHaveText("RM 7,215.00");
    await page.getByLabel("Tax already deducted (PCB or MTD)").fill("8000");
    await expect(page.getByRole("region", { name: "Your estimate" })).toContainText("Refund due");
    expect(await noHorizontalOverflow(page)).toBe(true);
    await page.reload();
    await expect(page.getByTestId("tax-payable")).toHaveText("RM 7,215.00");
  });

  test("loan calculator: reducing balance and flat rate", async ({ page }) => {
    await page.goto("/loan");
    await page.getByLabel("Loan amount").fill("300000");
    await page.getByLabel("Interest a year").fill("4");
    await page.getByLabel("Years to pay").fill("30");
    await expect(page.getByTestId("loan-monthly")).toHaveText("RM 1,432.25");
    await page.getByRole("radio", { name: "Flat rate" }).click();
    await page.getByLabel("Loan amount").fill("100000");
    await page.getByLabel("Flat rate a year").fill("3");
    await page.getByLabel("Years to pay").fill("9");
    await expect(page.getByTestId("loan-monthly")).toHaveText("RM 1,175.93");
    await expect(page.getByRole("region", { name: "Your payment" })).toContainText("Same cost as a yearly rate of");
    expect(await noHorizontalOverflow(page)).toBe(true);
  });

  test("money health: shows a score with what goes into it", async ({ page }) => {
    await page.goto("/health");
    await expect(page.getByRole("heading", { name: "Money health", level: 1 })).toBeVisible();
    await expect(page.getByTestId("health-score")).toHaveText(/^\d+$/);
    await expect(page.getByRole("region", { name: "What goes into it" })).toContainText("Money kept");
    expect(await noHorizontalOverflow(page)).toBe(true);
  });
});
