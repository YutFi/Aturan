/**
 * Runs public/sw.js in a sandbox with fake browser APIs and checks the rule that matters most:
 * nothing that belongs to a person's account is ever cached.
 */
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { beforeEach, describe, expect, it } from "vitest";

type Listener = (event: Record<string, unknown>) => void;

function load() {
  const listeners: Record<string, Listener> = {};
  const stored = new Map<string, Response | string>();
  const putKeys: string[] = [];
  const cacheApi = {
    open: async () => ({
      addAll: async (urls: string[]) => urls.forEach((u) => stored.set(u, "precached")),
      put: async (req: { url: string }) => { putKeys.push(new URL(req.url).pathname); },
    }),
    match: async (req: string | { url: string }) => {
      const key = typeof req === "string" ? req : new URL(req.url).pathname;
      return stored.has(key) ? (stored.get(key) as unknown) : undefined;
    },
    keys: async () => ["aturan-shell-v0", "other-app"],
    delete: async () => true,
  };
  const fetched: string[] = [];
  let offline = false;
  const sandbox = {
    self: {
      location: { origin: "https://aturan.test" },
      addEventListener: (type: string, fn: Listener) => { listeners[type] = fn; },
      skipWaiting: async () => undefined,
      clients: { claim: async () => undefined },
    },
    caches: cacheApi,
    URL,
    Response: class { ok = true; clone() { return this; } static error() { return { error: true }; } },
    fetch: async (req: { url: string }) => {
      fetched.push(new URL(req.url).pathname);
      if (offline) throw new TypeError("offline");
      return new sandbox.Response();
    },
  };
  runInNewContext(readFileSync("public/sw.js", "utf8"), sandbox);
  async function request(path: string, init: { method?: string; mode?: string; origin?: string } = {}) {
    let responded: Promise<unknown> | undefined;
    const event = {
      request: { url: `${init.origin ?? "https://aturan.test"}${path}`, method: init.method ?? "GET", mode: init.mode ?? "no-cors" },
      respondWith: (p: Promise<unknown>) => { responded = p; },
    };
    listeners.fetch(event);
    await responded;
    await new Promise((r) => setTimeout(r, 0));
    return { handled: responded !== undefined, result: responded ? await responded : undefined };
  }
  return { listeners, stored, putKeys, fetched, request, setOffline: (v: boolean) => { offline = v; } };
}

describe("service worker", () => {
  let sw: ReturnType<typeof load>;
  beforeEach(() => { sw = load(); });

  it("precaches the offline page on install", async () => {
    let done: Promise<unknown> | undefined;
    sw.listeners.install({ waitUntil: (p: Promise<unknown>) => { done = p; } });
    await done;
    expect(sw.stored.has("/offline")).toBe(true);
  });

  it("does not touch API, auth, non-GET or cross-origin requests", async () => {
    expect((await sw.request("/api/ingest")).handled).toBe(false);
    expect((await sw.request("/auth/confirm?code=x")).handled).toBe(false);
    expect((await sw.request("/dashboard", { method: "POST" })).handled).toBe(false);
    expect((await sw.request("/rest/v1/expenses", { origin: "https://abc.supabase.co" })).handled).toBe(false);
  });

  it("never stores a page or any account data", async () => {
    await sw.request("/dashboard", { mode: "navigate" });
    await sw.request("/analytics?month=2026-12", { mode: "navigate" });
    await sw.request("/settings");
    expect(sw.putKeys).toEqual([]);
  });

  it("shows the offline page when a navigation fails", async () => {
    sw.stored.set("/offline", "OFFLINE PAGE");
    sw.setOffline(true);
    const { result } = await sw.request("/dashboard", { mode: "navigate" });
    expect(result).toBe("OFFLINE PAGE");
  });

  it("caches only hashed build files and icons", async () => {
    await sw.request("/_next/static/chunks/abc.js");
    await sw.request("/icons/icon-192.png");
    expect(sw.putKeys).toEqual(["/_next/static/chunks/abc.js", "/icons/icon-192.png"]);
  });
});
