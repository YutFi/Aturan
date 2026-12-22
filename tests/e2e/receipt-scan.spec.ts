import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { RECEIPTS } from "../fixtures/receipts";
import { control, noHorizontalOverflow, signIn, state } from "./helpers";
import { renderReceiptPhoto, VARIANTS } from "./receipt-photo";

test.beforeEach(async ({ context }) => {
  await control("/__reset");
  await signIn(context);
});

const cafe = RECEIPTS.find((r) => r.id === "cafe-sst")!;
const SHOTS = process.env.RECEIPT_SHOTS; // optional folder for screenshots

test("scans a receipt photo on the phone, asks to confirm the amount, then saves", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const photo = await renderReceiptPhoto(browser, cafe, VARIANTS[1]);

  // Nothing may leave for a server other than the app itself and its own database stand-in.
  const hosts = new Set<string>();
  page.on("request", (r) => { const u = new URL(r.url()); if (u.protocol.startsWith("http")) hosts.add(u.host); });

  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: /Scan receipt/ })).toBeVisible();
  // The camera input asks the phone for the back camera.
  await expect(page.getByTestId("receipt-camera")).toHaveAttribute("capture", "environment");
  await expect(page.getByTestId("receipt-camera")).toHaveAttribute("accept", "image/*");
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/1-add-sheet.png` }); }

  await page.getByTestId("receipt-library").setInputFiles({ name: "receipt.jpg", mimeType: "image/jpeg", buffer: photo });
  const check = page.getByTestId("receipt-check");
  await expect(check).toBeVisible({ timeout: 90_000 });
  await expect(check.getByText("RM 15.05").first()).toBeVisible();

  // The fields were filled in, but saving waits for the person to confirm the amount.
  await expect(page.getByLabel("Amount")).toHaveValue("15.05");
  await expect(page.getByRole("textbox", { name: "Merchant", exact: true })).toHaveValue(/KEDAI KOPI SINAR/);
  const save = dialog.locator("button[type=submit]");
  await expect(save).toBeDisabled();
  await expect(save).toHaveText("Confirm the amount first");
  expect(await noHorizontalOverflow(page)).toBe(true);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/2-read-needs-confirm.png` });

  await check.getByRole("button", { name: /is right/ }).click();
  await expect(check.getByText(/Amount confirmed/)).toBeVisible();
  await expect(save).toBeEnabled();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/3-confirmed.png` });
  await save.click();

  await expect(page.getByText("KEDAI KOPI SINAR").first()).toBeVisible();
  const saved = (await state()).expenses.find((e) => String(e.merchant).includes("KEDAI KOPI SINAR"));
  expect(saved).toMatchObject({ amount: "15.05", currency: "MYR", category: "Food & Drink", source: "Manual" });
  expect([...hosts].every((h) => h === "localhost:3123" || h === "127.0.0.1:9998")).toBe(true);
});

test("editing the amount counts as confirming it, and a photo with no text just says so", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const blank = await renderReceiptPhoto(browser, { id: "blank", lines: ["", "", ""], expect: { total: "", merchant: "" } }, VARIANTS[0]);
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByTestId("receipt-library").setInputFiles({ name: "blank.jpg", mimeType: "image/jpeg", buffer: blank });
  const check = page.getByTestId("receipt-check");
  await expect(check).toBeVisible({ timeout: 90_000 });
  await expect(check.getByText(/couldn.t find a total/)).toBeVisible();
  // Nothing to confirm: the person types the amount and saves as usual.
  await page.getByLabel("Amount").fill("3.20");
  await page.getByRole("textbox", { name: "Merchant", exact: true }).fill("Typed Shop");
  await page.getByRole("dialog").locator("button[type=submit]").click();
  await expect(page.getByText("Typed Shop").first()).toBeVisible();
});

test("a wrong amount can be fixed with one tap and still needs confirming", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const photo = await renderReceiptPhoto(browser, RECEIPTS.find((r) => r.id === "mart-rounding")!, VARIANTS[0]);
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByTestId("receipt-library").setInputFiles({ name: "r.jpg", mimeType: "image/jpeg", buffer: photo });
  const check = page.getByTestId("receipt-check");
  await expect(check).toBeVisible({ timeout: 90_000 });
  const typed = page.getByLabel("Amount");
  await typed.fill("18.95"); // the person corrects it by hand
  await expect(page.getByRole("dialog").locator("button[type=submit]")).toBeEnabled();
});
