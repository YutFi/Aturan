import { expect, test } from "@playwright/test";
import { control, noHorizontalOverflow, signIn } from "./helpers";

// Synthetic data only. Dates are built from today so the three finished months always exist.
const now = new Date();
const kl = new Date(now.getTime() + 8 * 3_600_000); // Kuala Lumpur wall clock
const todayKl = kl.getUTCDate();
let n = 0;
const at = (monthsBack: number, day: number) => new Date(Date.UTC(kl.getUTCFullYear(), kl.getUTCMonth() - monthsBack, day, 4)).toISOString();
const spend = (amount: string, category: string, monthsBack: number, day: number) => ({
  id: `00000000-0000-4000-8000-${String(5000 + n++).padStart(12, "0")}`, amount, currency: "MYR", merchant: "Demo Shop", category,
  payment_method: "Card", source: "Manual", transaction_date: at(monthsBack, day),
});
const budget = (id: string, category: string, amount: string) => ({ id, category, amount, currency: "MYR", period: "monthly" });

test.beforeEach(async ({ context }) => {
  await control("/__reset");
  await signIn(context);
});

test.describe("budget helper", () => {
  test("suggests budgets from the last three months and sets them with one tap", async ({ page }) => {
    await control("/__expenses", {
      expenses: [
        ...[["300.00", 3], ["380.00", 2], ["340.00", 1]].map(([a, m]) => spend(a as string, "Food & Drink", m as number, 5)),
        ...[["100.00", 3], ["120.00", 2], ["110.00", 1]].map(([a, m]) => spend(a as string, "Transport", m as number, 6)),
        ...[["200.00", 3], ["220.00", 2], ["210.00", 1]].map(([a, m]) => spend(a as string, "Groceries", m as number, 7)),
      ],
    });
    await control("/__budgets", { budgets: [budget("b-food", "Food & Drink", "200.00")] });
    await page.goto("/budgets");

    // Tidy by default: only a one-line summary until it is tapped.
    const toggle = page.getByRole("button", { name: /Suggested budgets/ });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toContainText("4 ideas from your last 3 months of spending");
    await expect(page.getByTestId("budget-suggestions")).toHaveCount(0);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const list = page.getByTestId("budget-suggestions");
    await expect(page.getByText("Based on your last 3 months of your own spending")).toBeVisible();
    // Food: the typical month is RM340, so the RM200 limit is tight and the suggestion rounds up to RM350.
    const food = list.locator("li", { hasText: "Food & Drink" });
    await expect(food).toContainText("below a typical month");
    await expect(food).toContainText("RM 350.00");
    // Transport and Groceries have no budget yet.
    await expect(list.locator("li[data-kind=new]")).toHaveCount(3); // Overall + Transport + Groceries
    expect(await noHorizontalOverflow(page)).toBe(true);

    await food.getByRole("button", { name: "Raise to RM 350.00" }).click();
    await expect(page.getByRole("button", { name: "Edit Food & Drink budget" })).toBeVisible();
    await expect(page.getByText("of RM 350.00", { exact: true })).toBeVisible();
    await expect(list.locator("li", { hasText: "Food & Drink" })).toContainText("fits a typical month");

    await page.getByRole("button", { name: /^Add all \d+ new$/ }).click();
    await expect(page.getByRole("button", { name: "Edit Transport budget" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Edit Groceries budget" })).toBeVisible();
    await expect(page.getByText("Your budgets already match how you spend. Nice!")).toBeVisible();
  });

  test("explains itself when there is no finished month yet", async ({ page }) => {
    await page.goto("/budgets");
    await expect(page.getByText("Once you have a full month of spending")).toBeVisible();
  });

  test("warns mid-month on a budget's card and on the dashboard when it is heading over", async ({ page }) => {
    test.skip(todayKl < 5 || todayKl > 27, "Needs a day between the 5th and the 27th to tell early from late spending");
    await control("/__expenses", {
      expenses: [
        // Food is all spent early in the month, so nothing more is expected: on track.
        ...[3, 2, 1, 0].map((m) => spend("60.00", "Food & Drink", m, 2)),
        // Transport usually costs RM100 on the 28th, so RM70 already spent plus that passes a RM100 limit.
        ...[3, 2, 1].map((m) => spend("100.00", "Transport", m, 28)),
        spend("70.00", "Transport", 0, 2),
      ],
    });
    await control("/__budgets", { budgets: [budget("b-food", "Food & Drink", "100.00"), budget("b-trans", "Transport", "100.00")] });
    await page.goto("/budgets");
    const cards = page.locator("li.card", { has: page.getByTestId("budget-pace") });
    await expect(cards.filter({ hasText: "Transport" }).getByTestId("budget-pace")).toContainText("Heading over: on track for RM 170.00, about RM 70.00 too much.");
    await expect(cards.filter({ hasText: "Food & Drink" }).getByTestId("budget-pace")).toContainText("On track to finish around RM 60.00.");

    await page.goto("/dashboard");
    await expect(page.getByTestId("insights").getByText("Heading over your Transport budget")).toBeVisible();
  });
});
