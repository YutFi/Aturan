// Takes the screenshots used in README.md from the real built app, using the in-memory fake Supabase
// (synthetic data only). Usage:
//   npm run build && node scripts/readme-screenshots.mjs
// It starts the fake backend and the app itself, then writes PNGs to docs/assets/screens/.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium, devices } from "@playwright/test";

const APP = 3123, FAKE = 9998, USER_ID = "00000000-0000-4000-8000-000000000001";
// Headless Chromium drops the glass blur at a pixel ratio above 1, so the default is 1.
const SCALE = Number(process.env.SCREENSHOT_SCALE ?? 1);
const OUT = new URL("../docs/assets/screens/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const env = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${FAKE}`,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_e2e_fake",
  SUPABASE_SECRET_KEY: "sb_secret_e2e_fake",
  GOOGLE_CLIENT_ID: "e2e-client-id", GOOGLE_CLIENT_SECRET: "e2e-client-secret",
  TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"), CRON_SECRET: "e2e-cron-secret",
  NEXT_TELEMETRY_DISABLED: "1", FAKE_SUPABASE_PORT: String(FAKE),
};
const fake = spawn("node", ["tests/e2e/fake-supabase.mjs"], { env, stdio: "ignore" });
const app = spawn("npx", ["next", "start", "-p", String(APP)], { env, stdio: "ignore" });
const stop = () => { fake.kill(); app.kill(); };
process.on("exit", stop);

async function up(url) {
  for (let i = 0; i < 90; i++) { try { if ((await fetch(url)).status < 500) return; } catch {} await new Promise((r) => setTimeout(r, 1000)); }
  throw new Error(`not up: ${url}`);
}
await up(`http://127.0.0.1:${FAKE}/__state`);
await up(`http://localhost:${APP}/login`);

const b64 = (v) => Buffer.from(v).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = [b64(JSON.stringify({ alg: "HS256", typ: "JWT" })), b64(JSON.stringify({ sub: USER_ID, email: "demo@example.test", role: "authenticated", aud: "authenticated", exp })), b64("sig")].join(".");
const session = { access_token: jwt, refresh_token: "r", expires_at: exp, expires_in: 3600, token_type: "bearer", user: { id: USER_ID, email: "demo@example.test", user_metadata: { display_name: "Aisyah" } } };

const control = (path, body) => fetch(`http://127.0.0.1:${FAKE}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });

const browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {});
const SHOTS = [
  ["dashboard", "/dashboard"], ["analytics", "/analytics"], ["budgets", "/budgets"],
  ["setup", "/setup"], ["autotrack", "/autotrack?step=3"], ["archive", "/archive"],
];
for (const theme of ["dark", "light"]) {
  const ctx = await browser.newContext({ ...devices["iPhone 15"], browserName: undefined, defaultBrowserType: undefined, deviceScaleFactor: SCALE, colorScheme: theme });
  await ctx.addCookies([{ name: "sb-127-auth-token", value: `base64-${b64(JSON.stringify(session))}`, domain: "localhost", path: "/" }]);
  await ctx.addInitScript((t) => { try { localStorage.setItem("aturan-theme", t); localStorage.setItem("aturan-install-later", String(Date.now())); localStorage.setItem("aturan-name", "Aisyah"); localStorage.setItem("aturan-name-set", "1"); } catch {} }, theme);
  const page = await ctx.newPage();
  for (const [name, path] of SHOTS) {
    await control("/__reset");
    await page.goto(`http://localhost:${APP}${path}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(4500);
    await page.screenshot({ path: `${OUT}${name}-${theme}.png` });
    console.log("saved", `${name}-${theme}.png`);
  }
  await ctx.close();
}
await browser.close();
stop();
