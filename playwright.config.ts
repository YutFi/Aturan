import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests: the real built app in a real browser, against an in-memory stand-in for
 * Supabase (tests/e2e/fake-supabase.mjs). No real project, key or personal data is involved.
 * Run with `npm run test:e2e`. In CI, install the browser first: npx playwright install --with-deps chromium
 */
const APP_PORT = 3123;
const FAKE_PORT = 9998;

export const E2E_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${FAKE_PORT}`,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_e2e_fake",
  SUPABASE_SECRET_KEY: "sb_secret_e2e_fake",
  GOOGLE_CLIENT_ID: "e2e-client-id",
  GOOGLE_CLIENT_SECRET: "e2e-client-secret",
  // 32 bytes of a fixed, throwaway value used only by these tests.
  TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
  CRON_SECRET: "e2e-cron-secret",
  NEXT_TELEMETRY_DISABLED: "1",
};

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  timeout: 30_000,
  use: {
    baseURL: `http://localhost:${APP_PORT}`,
    trace: "off",
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  projects: [{ name: "iphone", use: { ...devices["iPhone 13"], browserName: "chromium", defaultBrowserType: "chromium" } }],
  webServer: [
    {
      command: "node tests/e2e/fake-supabase.mjs",
      url: `http://127.0.0.1:${FAKE_PORT}/__state`,
      reuseExistingServer: !process.env.CI,
      env: { FAKE_SUPABASE_PORT: String(FAKE_PORT) },
    },
    {
      command: `npm run build && npx next start -p ${APP_PORT}`,
      url: `http://localhost:${APP_PORT}/login`,
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
      env: E2E_ENV,
    },
  ],
});
