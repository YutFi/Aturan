/** Connect/callback routes and the daily job, with Supabase and Google replaced by fakes. */
import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const saved: Array<Record<string, unknown>> = [];
let exchange: () => Promise<unknown>;
const processed: string[] = [];

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => undefined, // outside a real request there is nothing to wait for
}));
vi.mock("@/lib/auth", () => ({ requireUser: async () => ({ id: "user-1", email: "a@example.test" }) }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name === "save_google_connection") { saved.push(args); return { error: null }; }
      if (name === "list_connected_drive_users") return { data: [{ user_id: "user-1" }, { user_id: "user-2" }], error: null };
      return { data: null, error: null };
    },
  }),
}));
vi.mock("@/lib/drive/google", async (orig) => {
  const real = await orig<typeof import("@/lib/drive/google")>();
  return { ...real, exchangeCode: () => exchange() };
});
vi.mock("@/lib/backup/supabase-store", () => ({ createDeps: () => ({}) }));
vi.mock("@/lib/backup/engine", () => ({
  processUser: async (_d: unknown, id: string) => { processed.push(id); return { status: "done", backedUp: ["2026-09"], failed: [], cleanup: { deleted: 2 } }; },
}));

import { GET as connect } from "@/app/api/google/connect/route";
import { GET as callback } from "@/app/api/google/callback/route";
import { GET as cron } from "@/app/api/cron/backup/route";
import { decryptSecret } from "@/lib/drive/crypto";
import { OAUTH_COOKIE } from "@/lib/drive/oauth-state";

const ORIGIN = "https://aturan.example.test";
const KEY = randomBytes(32).toString("base64");

beforeEach(() => {
  saved.length = 0;
  processed.length = 0;
  process.env.GOOGLE_CLIENT_ID = "client-id";
  process.env.GOOGLE_CLIENT_SECRET = "client-secret";
  process.env.TOKEN_ENCRYPTION_KEY = KEY;
  process.env.CRON_SECRET = "cron-secret-synthetic";
  exchange = async () => ({ refreshToken: "refresh-synthetic", accessToken: "a", scope: "openid email https://www.googleapis.com/auth/drive.file", email: "me@example.test" });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

async function startFlow() {
  const res = await connect(new NextRequest(`${ORIGIN}/api/google/connect`));
  const url = new URL(res.headers.get("location")!);
  const cookie = res.cookies.get(OAUTH_COOKIE)!.value;
  return { res, url, cookie, state: url.searchParams.get("state")! };
}

function cb(query: string, cookie?: string) {
  return callback(new NextRequest(`${ORIGIN}/api/google/callback?${query}`, { headers: cookie ? { cookie: `${OAUTH_COOKIE}=${cookie}` } : {} }));
}

describe("connect", () => {
  it("sends the person to Google for the minimum scopes, with PKCE and an httpOnly cookie", async () => {
    const { res, url } = await startFlow();
    expect(url.origin).toBe("https://accounts.google.com");
    expect(url.searchParams.get("scope")).toBe("openid email https://www.googleapis.com/auth/drive.file");
    expect(url.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/api/google/callback`);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    const c = res.cookies.get(OAUTH_COOKIE)!;
    expect(c.httpOnly).toBe(true);
    expect(c.sameSite).toBe("lax");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("goes back to Settings with a message when Google is not configured", async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    const res = await connect(new NextRequest(`${ORIGIN}/api/google/connect`));
    expect(res.headers.get("location")).toBe(`${ORIGIN}/settings?drive=not_configured`);
  });
});

describe("callback", () => {
  it("stores the refresh token encrypted, never in the clear, then returns to Settings", async () => {
    const { cookie, state } = await startFlow();
    const res = await cb(`code=abc&state=${state}`, cookie);
    expect(res.headers.get("location")).toBe(`${ORIGIN}/settings?drive=connected`);
    expect(saved).toHaveLength(1);
    expect(saved[0].p_user_id).toBe("user-1");
    expect(JSON.stringify(saved[0])).not.toContain("refresh-synthetic");
    expect(decryptSecret(saved[0].p_refresh_token_enc as string, Buffer.from(KEY, "base64"))).toBe("refresh-synthetic");
    expect(res.headers.get("location")).not.toContain("refresh");
  });

  it("refuses a missing, wrong or replayed state and stores nothing", async () => {
    const { cookie, state } = await startFlow();
    expect((await cb(`code=abc&state=${state}`)).headers.get("location")).toContain("drive=failed");
    expect((await cb(`code=abc&state=other`, cookie)).headers.get("location")).toContain("drive=failed");
    expect((await cb(`state=${state}`, cookie)).headers.get("location")).toContain("drive=failed");
    expect(saved).toHaveLength(0);
  });

  it("treats a cancelled consent as a normal outcome", async () => {
    const res = await cb("error=access_denied");
    expect(res.headers.get("location")).toBe(`${ORIGIN}/settings?drive=denied`);
    expect(saved).toHaveLength(0);
  });

  it("does not connect when the Drive permission was unticked", async () => {
    exchange = async () => ({ refreshToken: "r", accessToken: "a", scope: "openid email", email: null });
    const { cookie, state } = await startFlow();
    expect((await cb(`code=abc&state=${state}`, cookie)).headers.get("location")).toContain("drive=scope");
    expect(saved).toHaveLength(0);
  });

  it("reports failure without leaking details when Google rejects the code", async () => {
    exchange = async () => { throw new Error("invalid_grant: secret details"); };
    const { cookie, state } = await startFlow();
    const res = await cb(`code=abc&state=${state}`, cookie);
    expect(res.headers.get("location")).toBe(`${ORIGIN}/settings?drive=failed`);
    expect(saved).toHaveLength(0);
  });
});

describe("daily backup job", () => {
  const call = (auth?: string) => cron(new Request(`${ORIGIN}/api/cron/backup`, { headers: auth ? { authorization: auth } : {} }));

  it("rejects calls without the secret", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong")).status).toBe(401);
    expect((await call("cron-secret-synthetic")).status).toBe(401);
    expect(processed).toEqual([]);
  });

  it("is closed when no secret is configured", async () => {
    delete process.env.CRON_SECRET;
    expect((await call("Bearer ")).status).toBe(401);
    expect((await call()).status).toBe(401);
  });

  it("processes every connected user and returns counts only", async () => {
    const res = await call("Bearer cron-secret-synthetic");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", users: 2, backedUp: 2, failed: 0, deleted: 4, skipped: 0 });
    expect(processed).toEqual(["user-1", "user-2"]);
  });
});
