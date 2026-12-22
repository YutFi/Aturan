/** Daily exchange-rate job: authorised, stores rates, and keeps the old ones if the service is down. */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => undefined,
}));

const db = { upserts: [] as Array<{ rows: Array<Record<string, unknown>>; opts: unknown }>, rpcs: [] as string[], failSave: false };
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      upsert: async (rows: Array<Record<string, unknown>>, opts: unknown) => {
        if (table === "fx_rates") db.upserts.push({ rows, opts });
        return { error: db.failSave ? { code: "XX000" } : null };
      },
    }),
    rpc: async (name: string) => { db.rpcs.push(name); return { data: 2, error: null }; },
  }),
}));

import { GET } from "@/app/api/cron/fx/route";
import { FOREIGN_CURRENCIES } from "@/lib/fx";

const call = (auth?: string) => GET(new Request("https://aturan.example.test/api/cron/fx", { headers: auth ? { authorization: auth } : {} }));
const service = (res: () => Response | Promise<Response>) => vi.spyOn(globalThis, "fetch").mockImplementation(async () => res());
const goodAnswer = () => new Response(JSON.stringify({ base: "MYR", date: "2026-12-19", rates: Object.fromEntries(FOREIGN_CURRENCIES.map((c) => [c, 0.5])) }), { status: 200 });

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  process.env.CRON_SECRET = "cron-secret-synthetic";
  db.upserts.length = 0;
  db.rpcs.length = 0;
  db.failSave = false;
});

describe("GET /api/cron/fx", () => {
  it("refuses callers without the cron secret and never contacts the rate service", async () => {
    const spy = service(goodAnswer);
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong")).status).toBe(401);
    expect((await call("cron-secret-synthetic")).status).toBe(401);
    expect(spy).not.toHaveBeenCalled();
    delete process.env.CRON_SECRET;
    expect((await call("Bearer undefined")).status).toBe(401);
  });

  it("saves one row per currency for the day and re-prices approximate conversions", async () => {
    service(goodAnswer);
    const res = await call("Bearer cron-secret-synthetic");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", date: "2026-12-19", currencies: FOREIGN_CURRENCIES.length, repriced: 2 });
    expect(db.upserts).toHaveLength(1);
    expect(db.upserts[0].opts).toEqual({ onConflict: "currency,rate_date" });
    expect(db.upserts[0].rows[0]).toMatchObject({ currency: FOREIGN_CURRENCIES[0], rate_date: "2026-12-19", myr_per_unit: 2, source: "frankfurter" });
    expect(db.rpcs).toEqual(["reprice_fallback_expenses"]);
  });

  it("changes nothing when the rate service is down, and says the saved rates are being used", async () => {
    service(() => new Response("", { status: 503 }));
    const res = await call("Bearer cron-secret-synthetic");
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ status: "fetch_failed", usingSavedRates: true });
    expect(db.upserts).toHaveLength(0);
    expect(db.rpcs).toHaveLength(0);
  });

  it("does not store a nonsense answer", async () => {
    service(() => new Response(JSON.stringify({ base: "MYR", date: "2026-12-19", rates: { USD: -3 } }), { status: 200 }));
    expect((await call("Bearer cron-secret-synthetic")).status).toBe(502);
    expect(db.upserts).toHaveLength(0);
  });

  it("reports a database error without details", async () => {
    service(goodAnswer);
    db.failSave = true;
    const res = await call("Bearer cron-secret-synthetic");
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ status: "error" });
    expect(db.rpcs).toHaveLength(0);
  });
});
