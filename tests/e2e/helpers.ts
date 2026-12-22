import type { BrowserContext, Page } from "@playwright/test";

const FAKE = "http://127.0.0.1:9998";
const USER_ID = "00000000-0000-4000-8000-000000000001";

export const KNOWN_SECRET = `atr_${"a".repeat(64)}`;

function b64url(value: string) {
  return Buffer.from(value).toString("base64url");
}

/** A syntactically valid session cookie for the fake Supabase (cookie name derives from its host). */
export async function signIn(context: BrowserContext) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const jwt = [
    b64url(JSON.stringify({ alg: "HS256", typ: "JWT" })),
    b64url(JSON.stringify({ sub: USER_ID, email: "tester@example.test", role: "authenticated", aud: "authenticated", exp })),
    b64url("signature"),
  ].join(".");
  const session = { access_token: jwt, refresh_token: "refresh", expires_at: exp, expires_in: 3600, token_type: "bearer", user: { id: USER_ID, email: "tester@example.test" } };
  await context.addCookies([{ name: "sb-127-auth-token", value: `base64-${b64url(JSON.stringify(session))}`, domain: "localhost", path: "/" }]);
}

export async function control(path: string, body?: unknown) {
  const res = await fetch(`${FAKE}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
  return res.json();
}

export async function state(): Promise<{ bills: Array<Record<string, unknown>>; rules: Array<Record<string, unknown>>; taxProfiles: Array<Record<string, unknown>>; expenses: Array<Record<string, unknown>>; secretUsed: number; autotrack: Record<string, unknown> | null }> {
  return (await fetch(`${FAKE}/__state`)).json();
}

export async function noHorizontalOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
}
