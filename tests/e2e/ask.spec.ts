import { expect, test } from "@playwright/test";
import { control, noHorizontalOverflow, signIn } from "./helpers";

// Synthetic data only (the fake database's seed rows).
test.beforeEach(async ({ context }) => {
  await control("/__reset");
  await signIn(context);
});

test.describe("ask your data", () => {
  test("answers a question from the person's own records in one sentence", async ({ page }) => {
    await page.goto("/dashboard");
    const box = page.getByTestId("ask-box");
    await box.getByLabel("Your question").fill("How much did I spend on Test Grocer altogether?");
    await box.getByRole("button", { name: "Ask" }).click();
    await expect(box.getByTestId("ask-result")).toContainText(/You spent RM\s42\.30 on Test Grocer altogether, across 1 payment\./);
    expect(await noHorizontalOverflow(page)).toBe(true);
  });

  test("says it cannot answer, and an example question can be tapped", async ({ page }) => {
    await page.goto("/dashboard");
    const box = page.getByTestId("ask-box");
    await box.getByLabel("Your question").fill("will it rain tomorrow");
    await box.getByRole("button", { name: "Ask" }).click();
    await expect(box.getByTestId("ask-result")).toContainText("I can't answer that yet.");
    await box.getByRole("button", { name: "How much on food last month?" }).click();
    await expect(box.getByTestId("ask-result")).toContainText(/You spent|I found no spending/);
  });
});
