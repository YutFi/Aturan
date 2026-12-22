import { expect, test } from "@playwright/test";
import { control, noHorizontalOverflow, signIn } from "./helpers";

// Synthetic figures only.
const DAY = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + 8 * 3_600_000 + n * DAY).toISOString().slice(0, 10);

test.beforeEach(async ({ context }) => {
  await control("/__reset");
  await signIn(context);
});

test.describe("tax and payments", () => {
  test("has its own tab, and the old Income tax address still works", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("navigation", { name: "Main" }).last().getByRole("link", { name: "Payments" }).click();
    await expect(page).toHaveURL(/\/payments$/);
    await expect(page.getByRole("heading", { name: "Tax & payments" })).toBeVisible();
    for (const id of ["payments-income-tax", "payments-zakat", "payments-road-tax"]) await expect(page.getByTestId(id)).toBeVisible();
    expect(await noHorizontalOverflow(page)).toBe(true);

    await page.goto("/tax");
    await expect(page).toHaveURL(/\/payments\/tax$/);
    await expect(page.getByRole("heading", { name: "Income tax", exact: true })).toBeVisible();
  });

  test("shows saved income tax on the list, then opens it", async ({ page }) => {
    await control("/__tax", {
      rows: [{
        ya: 2026, income: "84000.00", tax_paid: "3000.00", other_deductions: "0.00", zakat: "0.00", spouse: false, disabled: false, kids: 0, kids_ed: 0,
        claims: {}, filing_type: "employment", deadline: inDays(10), reminders_on: true, filed: false,
      }],
    });
    await page.goto("/payments");
    const card = page.getByTestId("payments-income-tax");
    await expect(card).toContainText("YA 2026 estimate");
    await expect(card).toContainText("still to pay");
    await expect(card).toContainText("3,000.00 paid");
    await card.click();
    await expect(page).toHaveURL(/\/payments\/tax$/);
    await expect(page.getByLabel("Yearly taxable income (RM)")).toHaveValue("84000");
  });

  test("says plainly when income tax is not set up", async ({ page }) => {
    await page.goto("/payments");
    await expect(page.getByTestId("payments-income-tax")).toContainText("Not set up");
  });

  test("works out zakat on income against a minimum from the gold price", async ({ page }) => {
    await page.goto("/payments");
    await page.getByTestId("payments-zakat").click();
    await expect(page).toHaveURL(/\/payments\/zakat$/);
    await expect(page.getByTestId("zakat-message")).toContainText("Fill in");

    await page.getByLabel("Your income for the year (RM)").fill("60,000");
    await expect(page.getByTestId("zakat-message")).toContainText("Add today's gold price");
    await page.getByLabel("Gold price today (RM per gram)").fill("400");
    await expect(page.getByTestId("zakat-amount")).toContainText("1,500.00");
    await expect(page.getByTestId("zakat-message")).toContainText("Above the minimum of RM 34,000.00");

    await page.getByLabel("Your income for the year (RM)").fill("30000");
    await expect(page.getByTestId("zakat-amount")).toContainText("0.00");
    await expect(page.getByTestId("zakat-message")).toContainText("no zakat is due");
    expect(await noHorizontalOverflow(page)).toBe(true);
  });

  test("works out zakat on gold, silver and EPF", async ({ page }) => {
    await page.goto("/payments/zakat");
    await page.getByRole("radio", { name: "Gold" }).click();
    await page.getByLabel("Gold you keep (grams)").fill("100");
    await page.getByLabel("Gold price today (RM per gram)").fill("400");
    await expect(page.getByTestId("zakat-amount")).toContainText("1,000.00");

    await page.getByRole("radio", { name: "Silver" }).click();
    await page.getByLabel("Silver you keep (grams)").fill("600");
    await page.getByLabel("Silver price today (RM per gram)").fill("5");
    await expect(page.getByTestId("zakat-amount")).toContainText("75.00");

    await page.getByRole("radio", { name: "EPF" }).click();
    await page.getByLabel("EPF savings (RM)").fill("10000");
    await expect(page.getByTestId("zakat-amount")).toContainText("250.00");
  });

  test("shows road tax for an engine size", async ({ page }) => {
    await page.goto("/payments");
    await page.getByTestId("payments-road-tax").click();
    await expect(page).toHaveURL(/\/payments\/road-tax$/);
    await page.getByLabel("Engine size (cc)").fill("1498");
    await expect(page.getByTestId("road-tax-amount")).toContainText("90.00");
    await page.getByLabel("Engine size (cc)").fill("1700");
    await expect(page.getByTestId("road-tax-amount")).toContainText("240.00");
    await page.getByLabel("Engine size (cc)").fill("abc");
    await expect(page.getByTestId("road-tax-message")).toContainText("Enter your engine size in cc");
  });
});
