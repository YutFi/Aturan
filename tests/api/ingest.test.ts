/**
 * API tests for POST /api/ingest. The Supabase admin client is replaced by an in-memory fake
 * (database behaviour itself is covered by tests/db). All messages are synthetic.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => undefined, // outside a real request there is nothing to wait for
}));

type Fake = {
  secrets: Map<string, string>;
  limits: Map<string, number>;
  expenses: Array<Record<string, unknown>>;
  failInsert: boolean;
  failRateLimit: boolean;
  rpcCalls: string[];
  rules: Array<Record<string, unknown>> | null;
};
const fake: Fake = { secrets: new Map(), limits: new Map(), expenses: [], failInsert: false, failRateLimit: false, rpcCalls: [], rules: [] };

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      fake.rpcCalls.push(name);
      if (name === "rate_limit_hit") {
        if (fake.failRateLimit) return { data: null, error: { code: "XX000", message: "boom" } };
        const key = String(args.p_key);
        const increment = args.p_increment !== false;
        const hits = (fake.limits.get(key) ?? 0) + (increment ? 1 : 0);
        if (increment) fake.limits.set(key, hits);
        return { data: increment ? hits <= Number(args.p_limit) : hits < Number(args.p_limit), error: null };
      }
      if (name === "resolve_webhook_secret") {
        return { data: fake.secrets.get(String(args.p_secret)) ?? null, error: null };
      }
      if (name === "ingest_expense") {
        if (fake.failInsert) return { data: null, error: { code: "23514", message: "db down" } };
        const at = Date.parse(String(args.p_transaction_date));
        const dup = fake.expenses.find(
          (e) =>
            e.user_id === args.p_user_id && e.amount === args.p_amount && e.currency === args.p_currency &&
            String(e.merchant).toLowerCase() === String(args.p_merchant).toLowerCase() && e.entry_type === args.p_entry_type &&
            Math.abs(Date.parse(String(e.transaction_date)) - at) <= 60_000,
        );
        if (dup) return { data: [{ result_status: "duplicate", expense_id: dup.id }], error: null };
        const row = { id: `exp-${fake.expenses.length + 1}`, user_id: args.p_user_id, amount: args.p_amount,
          currency: args.p_currency, merchant: args.p_merchant, category: args.p_category,
          payment_method: args.p_payment_method, raw_text: args.p_raw_text, source: args.p_source, transaction_date: args.p_transaction_date,
          entry_type: args.p_entry_type, from_account: args.p_from_account, to_account: args.p_to_account };
        fake.expenses.push(row);
        return { data: [{ result_status: "created", expense_id: row.id }], error: null };
      }
      throw new Error(`unexpected rpc ${name}`);
    },
    from: (table: string) =>
      table === "category_rules"
        ? { select: () => ({ eq: () => ({ limit: async () => (fake.rules ? { data: fake.rules, error: null } : { data: null, error: { code: "42P01", message: "missing" } }) }) }) }
        : { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { timezone: "Asia/Kuala_Lumpur" }, error: null }) }) }) },
  }),
}));

import { POST, GET } from "@/app/api/ingest/route";

const SECRET = "atr_" + "a".repeat(64);
const USER = "11111111-1111-1111-1111-111111111111";

function post(body: unknown, init: { headers?: Record<string, string>; raw?: string } = {}) {
  return POST(
    new Request("https://aturan.test/api/ingest", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.7", ...init.headers },
      body: init.raw ?? JSON.stringify(body),
    }),
  );
}
const valid = { webhook_secret: SECRET, raw_text: "RM25.90 spent at McDonald's using card ending 1234", source: "Maybank Notification" };

beforeEach(() => {
  fake.secrets = new Map([[SECRET, USER]]);
  fake.limits = new Map();
  fake.expenses = [];
  fake.failInsert = false;
  fake.failRateLimit = false;
  fake.rpcCalls = [];
  fake.rules = [];
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("POST /api/ingest", () => {
  it("saves a valid notification", async () => {
    const res = await post(valid);
    const json = await res.json();
    expect(res.status).toBe(201);
    expect(json.status).toBe("success");
    // The Shortcut shows this sentence as it is, so it must read like a person wrote it.
    expect(json.message).toBe("Successfully entered RM25.90 from McDonald's into Aturan!");
    expect(json.expense).toMatchObject({ amount: "25.90", currency: "MYR", merchant: "McDonald's", category: "Food & Drink", payment_method: "Card" });
    expect(fake.expenses).toHaveLength(1);
    expect(fake.expenses[0].user_id).toBe(USER);
  });

  it("never echoes the secret or raw message text", async () => {
    const text = await (await post(valid)).text();
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain("card ending 1234");
  });

  it("rejects an unknown secret with 401 and saves nothing", async () => {
    const res = await post({ ...valid, webhook_secret: "atr_wrongwrongwrong" });
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.status).toBe("unauthorized");
    expect(json.message).toMatch(/does not recognise this Shortcut/);
    expect(fake.expenses).toHaveLength(0);
  });

  it("ignores any user_id supplied in the body", async () => {
    await post({ ...valid, user_id: "99999999-9999-9999-9999-999999999999" });
    expect(fake.expenses[0].user_id).toBe(USER);
  });

  it("rejects missing or invalid fields with 400", async () => {
    for (const body of [{}, { webhook_secret: SECRET }, { ...valid, raw_text: "" }, { ...valid, raw_text: 123 }, { ...valid, webhook_secret: "x" }, [], "text", null]) {
      const res = await post(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect((await res.json()).status).toBe("invalid_request");
    }
  });

  it("rejects invalid JSON with 400", async () => {
    const res = await post(null, { raw: "{not json" });
    expect(res.status).toBe(400);
  });

  it("requires a JSON content type (415)", async () => {
    const res = await post(valid, { headers: { "content-type": "text/plain" } });
    expect(res.status).toBe(415);
    expect(fake.expenses).toHaveLength(0);
  });

  it("rejects oversized bodies (413), including when Content-Length is missing or false", async () => {
    const big = JSON.stringify({ ...valid, raw_text: "x".repeat(20_000) });
    expect((await post(null, { raw: big })).status).toBe(413);
    expect((await post(null, { raw: big, headers: { "content-length": "10" } })).status).toBe(413);
  });

  it("only allows POST (405)", async () => {
    const res = await GET();
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
  });

  it("ignores promotional messages", async () => {
    const res = await post({ ...valid, raw_text: "WIN a RM500 voucher! Claim now. Lucky draw." });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe("ignored_promotional_message");
    expect(json.message).toMatch(/advert/);
    expect(fake.expenses).toHaveLength(0);
  });

  it("still saves a real purchase that mentions a promotion", async () => {
    const res = await post({ ...valid, raw_text: "RM45.00 spent at Starbucks. You earned bonus reward points!" });
    expect((await res.json()).status).toBe("success");
  });

  it("flags duplicates within the window and does not save twice", async () => {
    expect((await (await post(valid)).json()).status).toBe("success");
    const again = await post(valid);
    expect(again.status).toBe(200);
    const dup = await again.json();
    expect(dup.status).toBe("ignored_duplicate_transaction");
    expect(dup.message).toMatch(/already in Aturan/);
    expect(fake.expenses).toHaveLength(1);
  });

  it("returns invalid_transaction (422) for unclear messages and saves nothing", async () => {
    for (const raw_text of [
      "Your card was used at Test Shop.",
      "You spent $15.00 at Test Shop.",
      "Payment of RM10.00 to Test Shop was declined.",
    ]) {
      const res = await post({ ...valid, raw_text });
      const json = await res.json();
      expect(res.status, raw_text).toBe(422);
      expect(json.status).toBe("invalid_transaction");
      expect(json.message).toMatch(/could not read this message/);
      expect(Array.isArray(json.reasons)).toBe(true);
    }
    expect(fake.expenses).toHaveLength(0);
  });

  it("saves money received and wallet top-ups as their own entry types, with from and to", async () => {
    const income = await post({ ...valid, source: "Maybank Notification", raw_text: "RM100.00 received from Test Person." });
    expect(income.status).toBe(201);
    expect((await income.json()).expense).toMatchObject({ entry_type: "income", from_account: "Test Person", to_account: "Maybank" });

    const topup = await post({ ...valid, source: "Touch 'n Go eWallet", raw_text: "You have topped up RM50.00 into your Touch 'n Go eWallet from Maybank." });
    expect(topup.status).toBe(201);
    expect((await topup.json()).expense).toMatchObject({ entry_type: "topup", from_account: "Maybank", to_account: "Touch 'n Go eWallet" });
    expect(fake.expenses.map((e) => e.entry_type)).toEqual(["income", "topup"]);
  });

  it("returns a generic 500 when the database insert fails, without leaking details", async () => {
    fake.failInsert = true;
    const res = await post(valid);
    const text = await res.text();
    expect(res.status).toBe(500);
    expect(JSON.parse(text).status).toBe("error");
    expect(JSON.parse(text).message).toMatch(/Something went wrong/);
    expect(text).not.toContain("db down");
    expect(text).not.toContain(SECRET);
  });

  it("returns 500 (and stores nothing) when the rate limiter is unavailable", async () => {
    fake.failRateLimit = true;
    const res = await post(valid);
    expect(res.status).toBe(500);
    expect(fake.expenses).toHaveLength(0);
  });

  it("does not log the secret or message text on failure", async () => {
    fake.failInsert = true;
    await post(valid);
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).not.toContain(SECRET);
    expect(logged).not.toContain("McDonald");
  });

  it("locks out an address after repeated bad secrets (429)", async () => {
    for (let i = 0; i < 10; i++) {
      expect((await post({ ...valid, webhook_secret: `atr_bad${i}xxxxxxxx` })).status).toBe(401);
    }
    const blocked = await post(valid); // even the right secret is refused while locked out
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBe("60");
    expect(fake.expenses).toHaveLength(0);
  });

  it("limits request volume per address (429)", async () => {
    let last = 0;
    for (let i = 0; i < 61; i++) last = (await post({ ...valid, raw_text: `RM${i + 1}.00 spent at Cafe${i}` })).status;
    expect(last).toBe(429);
  });

  it("uses the time written in the message, in the user's time zone", async () => {
    await post({ ...valid, raw_text: "RM8.00 spent at Test Cafe on 02/12/2026 13:45." });
    expect(fake.expenses[0].transaction_date).toBe("2026-12-02T05:45:00.000Z");
  });

  it("ignores a transaction time far in the future", async () => {
    const before = Date.now();
    await post({ ...valid, raw_text: "RM8.00 spent at Test Cafe on 02/12/2099 13:45." });
    expect(Date.parse(String(fake.expenses[0].transaction_date))).toBeGreaterThanOrEqual(before);
  });
});

describe("learned categories", () => {
  const rule = (kind: string, key: string, category: string, hits = 1) => ({ kind, key, category, hits });

  it("saves the learned category instead of the built-in one", async () => {
    expect((await (await post(valid)).json()).expense.category).toBe("Food & Drink");
    fake.expenses = [];
    fake.rules = [rule("merchant", "mcdonald s", "Entertainment")];
    const res = await post(valid);
    const json = await res.json();
    expect(res.status).toBe(201);
    expect(json.expense.category).toBe("Entertainment");
    expect(fake.expenses[0].category).toBe("Entertainment");
  });

  it("still saves with the built-in category when the rules table is missing", async () => {
    fake.rules = null;
    const res = await post(valid);
    expect(res.status).toBe(201);
    expect((await res.json()).expense.category).toBe("Food & Drink");
  });

  it("ignores rules with a category that no longer exists", async () => {
    fake.rules = [rule("merchant", "mcdonald s", "Gambling")];
    expect((await (await post(valid)).json()).expense.category).toBe("Food & Drink");
  });

  it("never changes money received or top-ups", async () => {
    fake.rules = [rule("merchant", "demo employer", "Shopping")];
    const res = await post({ ...valid, raw_text: "RM3000.00 received from DEMO EMPLOYER into your account" });
    const json = await res.json();
    expect(res.status).toBe(201);
    expect(json.expense.entry_type).toBe("income");
    expect(json.expense.category).toBe("Other");
  });
});
