import { expect, test } from "@playwright/test";
import { KNOWN_SECRET, control, state } from "./helpers";

test.beforeEach(async () => { await control("/__reset"); });

test.describe("signed out", () => {
  for (const path of ["/dashboard", "/analytics", "/budgets", "/bills", "/setup", "/settings", "/archive", "/parser-test"]) {
    test(`${path} redirects to the login page`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login\?next=/);
      await expect(page.getByRole("button", { name: "Sign in" }).last()).toBeVisible();
    });
  }

  test("the sign-in password can be peeked at and hidden again", async ({ page }) => {
    await page.goto("/login");
    const password = page.getByLabel("Password", { exact: true });
    await password.fill("synthetic-pass-1");
    await expect(password).toHaveAttribute("type", "password");
    const eye = page.getByRole("button", { name: "Show password" });
    const box = await eye.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
    await eye.click();
    await expect(password).toHaveAttribute("type", "text");
    await expect(password).toHaveValue("synthetic-pass-1");
    await page.getByRole("button", { name: "Hide password" }).click();
    await expect(password).toHaveAttribute("type", "password");
  });

  test("register has a separate eye on the password and the confirm field", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("tab", { name: "Register" }).click();
    await expect(page.getByRole("button", { name: "Show password" })).toHaveCount(2);
    const confirm = page.getByLabel("Confirm password");
    await confirm.fill("synthetic-pass-1");
    await page.getByRole("button", { name: "Show password" }).nth(1).click();
    await expect(confirm).toHaveAttribute("type", "text");
    await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("type", "password");
  });

  test("sends security headers", async ({ request }) => {
    const res = await request.get("/login");
    const h = res.headers();
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["strict-transport-security"]).toContain("max-age");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["x-powered-by"]).toBeUndefined();
  });

  test("serves an installable manifest, icons and the offline page", async ({ request, page }) => {
    const manifest = await (await request.get("/manifest.webmanifest")).json();
    expect(manifest).toMatchObject({ name: expect.stringContaining("Aturan"), display: "standalone" });
    for (const icon of manifest.icons as Array<{ src: string }>) expect((await request.get(icon.src)).status()).toBe(200);
    await page.goto("/offline");
    await expect(page.getByText(/offline/i).first()).toBeVisible();
  });

  test("never caches account pages or API calls in the service worker", async ({ request }) => {
    const sw = await (await request.get("/sw.js")).text();
    expect(sw).toContain("/api/");
    expect((await request.get("/sw.js")).headers()["cache-control"]).toContain("no-cache");
  });
});

test.describe("API routes", () => {
  const post = (request: import("@playwright/test").APIRequestContext, data: unknown, headers: Record<string, string> = { "content-type": "application/json" }) =>
    request.post("/api/ingest", { data: typeof data === "string" ? data : JSON.stringify(data), headers });

  test("ingest rejects a wrong secret, wrong content type and wrong method", async ({ request }) => {
    const bad = await post(request, { webhook_secret: "atr_wrong", raw_text: "You paid RM7.00 to Test Cafe", source: "Shortcut" });
    expect(bad.status()).toBe(401);
    expect(await bad.json()).toMatchObject({ status: "unauthorized" });
    expect((await post(request, "x=1", { "content-type": "text/plain" })).status()).toBe(415);
    expect((await request.get("/api/ingest")).status()).toBe(405);
    expect((await post(request, { raw_text: "hi" })).status()).toBe(400);
  });

  test("ingest saves a synthetic payment once and ignores a repeat", async ({ request }) => {
    const payload = { webhook_secret: KNOWN_SECRET, raw_text: "You paid RM7.00 to Test Cafe via DuitNow QR", source: "Shortcut" };
    const first = await post(request, payload);
    expect(first.status()).toBe(201);
    expect(await first.json()).toMatchObject({ status: "success", expense: { amount: "7.00", currency: "MYR" } });
    const again = await post(request, payload);
    expect(await again.json()).toMatchObject({ status: "ignored_duplicate_transaction" });
    expect((await state()).expenses.filter((e) => e.merchant && String(e.merchant).includes("Test Cafe"))).toHaveLength(1);
  });

  test("ingest converts a payment in another currency to ringgit and keeps the original", async ({ request }) => {
    const payload = { webhook_secret: KNOWN_SECRET, raw_text: "You paid USD 10.00 to Fx Demo Streaming via Visa card", source: "Shortcut" };
    const first = await post(request, payload);
    expect(first.status()).toBe(201);
    const body = await first.json();
    expect(body).toMatchObject({ status: "success", expense: { amount: "44.00", currency: "MYR", original_amount: "10.00", original_currency: "USD" } });
    expect(body.message).toBe("Successfully entered RM44.00 (USD 10.00) from Fx Demo Streaming into Aturan!");
    // The same payment sent again is still recognised, even though it was stored as ringgit.
    expect(await (await post(request, payload)).json()).toMatchObject({ status: "ignored_duplicate_transaction" });
    const saved = (await state()).expenses.filter((e) => String(e.merchant).includes("Fx Demo Streaming"));
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ amount: "44.00", currency: "MYR", original_amount: "10.00", original_currency: "USD", fx_rate: "4.4" });
  });

  test("ingest ignores promotions and refuses messages with no amount", async ({ request }) => {
    const promo = await post(request, { webhook_secret: KNOWN_SECRET, raw_text: "Get 20% off today! Use code SAVE20, valid until Friday.", source: "Shortcut" });
    expect(promo.status()).toBe(200);
    expect(await promo.json()).toMatchObject({ status: "ignored_promotional_message" });
    const noAmount = await post(request, { webhook_secret: KNOWN_SECRET, raw_text: "Thanks for shopping with us", source: "Shortcut" });
    expect(noAmount.status()).toBe(422);
  });

  test("ingest never echoes the message text or the secret", async ({ request }) => {
    const res = await post(request, { webhook_secret: KNOWN_SECRET, raw_text: "You paid RM3.30 to Secretive Shop", source: "Shortcut" });
    const text = await res.text();
    expect(text).not.toContain(KNOWN_SECRET);
    expect(text).not.toContain("You paid RM3.30");
  });

  test("ingest is rate limited", async ({ request }) => {
    await control("/__rate_limit", { on: true });
    const res = await post(request, { webhook_secret: KNOWN_SECRET, raw_text: "You paid RM1.00 to X", source: "Shortcut" });
    expect(res.status()).toBe(429);
    await control("/__rate_limit", { on: false });
  });

  test("the daily backup job refuses calls without its secret", async ({ request }) => {
    expect((await request.get("/api/cron/backup")).status()).toBe(401);
    expect((await request.get("/api/cron/backup", { headers: { authorization: "Bearer nope" } })).status()).toBe(401);
  });

  test("Connect Google Drive asks only for the minimum permissions", async ({ context, request }) => {
    const { signIn } = await import("./helpers");
    await signIn(context);
    const cookies = await context.cookies();
    const res = await request.get("/api/google/connect", { maxRedirects: 0, headers: { cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") } });
    expect(res.status()).toBe(307);
    const url = new URL(res.headers().location);
    expect(url.origin).toBe("https://accounts.google.com");
    expect(url.searchParams.get("scope")).toBe("openid email https://www.googleapis.com/auth/drive.file");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("redirect_uri")).toBe("http://localhost:3123/api/google/callback");
    expect(res.headers()["set-cookie"]).toMatch(/HttpOnly/i);
  });

  test("the Google callback refuses a request without the matching state", async ({ context, request }) => {
    const { signIn } = await import("./helpers");
    await signIn(context);
    const cookies = await context.cookies();
    const res = await request.get("/api/google/callback?code=abc&state=forged", { maxRedirects: 0, headers: { cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") } });
    expect(res.headers().location).toContain("drive=failed");
  });
});
