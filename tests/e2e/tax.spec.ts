import { expect, test } from "@playwright/test";
import { control, noHorizontalOverflow, signIn, state } from "./helpers";

// Synthetic figures only.
const DAY = 86_400_000;
/** A calendar day like "2027-05-15", this many days from today (Kuala Lumpur is UTC+8, so shift before cutting). */
const inDays = (n: number) => new Date(Date.now() + 8 * 3_600_000 + n * DAY).toISOString().slice(0, 10);

function savedRow(extra: Record<string, unknown> = {}) {
  return {
    ya: 2026, income: "84000.00", tax_paid: "3000.00", other_deductions: "0.00", zakat: "0.00", spouse: false, disabled: false, kids: 0, kids_ed: 0,
    claims: {}, filing_type: "employment", deadline: inDays(10), reminders_on: true, filed: false, ...extra,
  };
}

test.beforeEach(async ({ context }) => {
  await control("/__reset");
  await signIn(context);
});

test.describe("income tax estimate", () => {
  test("opens from the dashboard and works out tax live", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("link", { name: /Income tax/ }).click();
    await expect(page).toHaveURL(/\/tax/);
    await expect(page.getByRole("heading", { name: "Income tax", exact: true })).toBeVisible();
    await expect(page.getByTestId("tax-balance")).toContainText("Add your yearly income");

    await page.getByLabel("Yearly taxable income (RM)").fill("60,000");
    await page.getByLabel("Tax already paid (RM)").fill("1000");
    await expect(page.getByTestId("tax-chargeable")).toContainText("51,000.00");
    await expect(page.getByTestId("tax-payable")).toContainText("1,610.00");
    await expect(page.getByTestId("tax-balance")).toContainText("610.00 still to pay");

    // A relief is capped, and a refund shows when more was paid than owed.
    await page.getByLabel("Lifestyle").fill("9000");
    await expect(page.getByTestId("tax-chargeable")).toContainText("48,500.00");
    await page.getByLabel("Tax already paid (RM)").fill("5000");
    await expect(page.getByTestId("tax-balance")).toContainText("get about");

    // Zakat comes off the tax itself.
    await page.getByLabel("Zakat and fitrah paid (RM)").fill("100");
    await page.getByText("How it adds up").click();
    await expect(page.getByText("Zakat, ringgit for ringgit")).toBeVisible();
    expect(await noHorizontalOverflow(page)).toBe(true);

    await page.getByRole("button", { name: "Clear everything" }).click();
    await expect(page.getByTestId("tax-payable")).toContainText("0.00");
  });

  test("says what it does and does not use", async ({ page }) => {
    await page.goto("/tax");
    await expect(page.getByText("Budget 2027 changes", { exact: false })).toBeVisible();
    await expect(page.getByText("not tax advice", { exact: false })).toBeVisible();
    await expect(page.getByText("LHDN has not published YA 2026 rates yet", { exact: false })).toBeVisible();
    await page.getByLabel("Tax year").selectOption("2025");
    await expect(page.getByText("LHDN has not published", { exact: false })).toHaveCount(0);
  });

  test("saves figures only when asked, and brings them back", async ({ page }) => {
    await page.goto("/tax");
    await page.getByLabel("Yearly taxable income (RM)").fill("84000");
    await page.getByLabel("Tax already paid (RM)").fill("3000");
    await page.getByLabel("EPF contributions").fill("4000");
    await page.getByLabel("Filing date").fill(inDays(10));
    expect((await state()).taxProfiles).toHaveLength(0);

    await page.getByRole("button", { name: "Save my figures and reminder" }).click();
    await expect(page.getByTestId("tax-save-message")).toContainText("Saved to your account");
    const rows = (await state()).taxProfiles;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ ya: 2026, income: "84000.00", tax_paid: "3000.00", claims: { epf: 4000 }, reminders_on: true, filed: false });

    await page.reload();
    await expect(page.getByLabel("Yearly taxable income (RM)")).toHaveValue("84000");
    await expect(page.getByLabel("EPF contributions")).toHaveValue("4000");
    await expect(page.getByRole("button", { name: "Save changes" })).toBeVisible();

    await page.getByRole("button", { name: "Remove saved figures" }).click();
    await expect(page.getByTestId("tax-save-message")).toContainText("Removed");
    expect((await state()).taxProfiles).toHaveLength(0);
  });

  test("still works as a calculator before the database update has been run", async ({ page }) => {
    await control("/__tax", { missing: true });
    await page.goto("/tax");
    await page.getByLabel("Yearly taxable income (RM)").fill("60000");
    await expect(page.getByTestId("tax-payable")).toContainText("1,610.00");
    await expect(page.getByText("Saving needs a one-time database update")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save my figures and reminder" })).toHaveCount(0);
    await page.goto("/dashboard");
    await expect(page.getByRole("link", { name: /Income tax/ })).toBeVisible();
  });
});

test.describe("income tax reminder", () => {
  test("shows a due-on reminder with the estimate on the dashboard", async ({ page }) => {
    await control("/__tax", { rows: [savedRow()] });
    await page.goto("/dashboard");
    const card = page.getByTestId("tax-reminder-card");
    await expect(card).toContainText("Income tax for YA 2026 is due on");
    await expect(card).toContainText("in 10 days");
    await expect(card).toContainText("Your estimate: RM 4,650.00 tax, about RM 1,650.00 still to pay.");
    await expect(card).not.toContainText(/already (filed|paid)/i);
    await card.click();
    await expect(page).toHaveURL(/\/tax/);
    await expect(page.getByTestId("tax-reminder-preview")).toContainText("in 10 days");
  });

  test("after the date it says was due on and never claims it is paid", async ({ page }) => {
    await control("/__tax", { rows: [savedRow({ deadline: inDays(-3) })] });
    await page.goto("/dashboard");
    const card = page.getByTestId("tax-reminder-card");
    await expect(card).toContainText("was due on");
    await expect(card).toContainText("If you have not filed or paid yet");
  });

  test("far ahead it is a quiet line, and marking filed or switching it off hides the reminder", async ({ page }) => {
    await control("/__tax", { rows: [savedRow({ deadline: inDays(120) })] });
    await page.goto("/dashboard");
    await expect(page.getByTestId("tax-reminder-card")).toContainText("is due on");
    await expect(page.getByTestId("tax-reminder-card")).not.toContainText("in 120 days");

    await control("/__tax", { rows: [savedRow({ filed: true })] });
    await page.goto("/dashboard");
    await expect(page.getByTestId("tax-reminder-card")).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Income tax/ })).toBeVisible();

    await control("/__tax", { rows: [savedRow({ reminders_on: false })] });
    await page.goto("/dashboard");
    await expect(page.getByTestId("tax-reminder-card")).toHaveCount(0);
  });

  test("downloads a calendar file with alarms", async ({ page }) => {
    await page.goto("/tax");
    await page.getByLabel("Filing date").fill("2027-05-15");
    const link = page.getByRole("link", { name: "Add to my calendar" });
    await expect(link).toHaveAttribute("href", "/api/tax/calendar?year=2026&due=2027-05-15");
    const res = await page.request.get("/api/tax/calendar?year=2026&due=2027-05-15");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("text/calendar");
    expect(res.headers()["content-disposition"]).toContain("aturan-income-tax-ya2026.ics");
    const body = await res.text();
    expect(body).toContain("BEGIN:VCALENDAR");
    expect(body).toContain("DTSTART;VALUE=DATE:20270515");
    expect((body.match(/BEGIN:VALARM/g) ?? []).length).toBe(7);
    expect((await page.request.get("/api/tax/calendar?year=2026&due=nope")).status()).toBe(400);
  });

  test("setup offers it as an optional step", async ({ page }) => {
    await page.goto("/setup");
    const card = page.getByRole("link", { name: /Plan for income tax/ });
    await expect(card).toContainText("You can skip this");
    await card.click();
    await expect(page).toHaveURL(/\/tax/);
  });
});
