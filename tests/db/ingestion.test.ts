/**
 * Tests for the Phase 3 database functions: duplicate-protected insert and rate limiter.
 * Synthetic data only. Run with `npm run test:db`.
 */
import { randomUUID } from "node:crypto";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const run = url ? describe : describe.skip;

let admin: Client;
let pool: Pool;
let userA: string;
let userB: string;

async function newUser(): Promise<string> {
  const id = randomUUID();
  await admin.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@example.test`]);
  return id;
}

type Ingest = { result_status: "created" | "duplicate"; expense_id: string };

async function ingest(
  client: { query: Client["query"] },
  user: string,
  o: { amount?: string; merchant?: string; at?: string; currency?: string } = {},
): Promise<Ingest> {
  const { rows } = await client.query(
    `select * from public.ingest_expense($1, $2, $3, $4, 'Food & Drink', 'Card', 'synthetic text', 'Test', $5::timestamptz)`,
    [user, o.amount ?? "12.50", o.currency ?? "MYR", o.merchant ?? "Synthetic Cafe", o.at ?? "2026-12-02T10:00:00Z"],
  );
  return rows[0] as Ingest;
}

async function count(user: string): Promise<number> {
  const { rows } = await admin.query("select count(*)::int as n from public.expenses where user_id = $1", [user]);
  return rows[0].n;
}

run("ingestion functions", () => {
  beforeAll(async () => {
    admin = new Client({ connectionString: url });
    await admin.connect();
    pool = new Pool({ connectionString: url, max: 12 });
    userA = await newUser();
    userB = await newUser();
  });
  afterAll(async () => {
    await pool?.end();
    await admin?.end();
  });

describe("ingest_expense", () => {
  it("stores money received and wallet top-ups with their own type, from and to", async () => {
    const userC = await newUser();
    const income = await admin.query(
      `select * from public.ingest_expense($1, '250.00', 'MYR', 'TEST PERSON', 'Other', null, 'synthetic', 'Test', '2026-12-02T10:00:00Z'::timestamptz, 'income', 'TEST PERSON', 'Maybank')`,
      [userC],
    );
    expect(income.rows[0].result_status).toBe("created");
    const topup = await admin.query(
      `select * from public.ingest_expense($1, '250.00', 'MYR', 'TEST PERSON', 'Other', null, 'synthetic', 'Test', '2026-12-02T10:00:00Z'::timestamptz, 'topup', 'Maybank', 'Touch ''n Go eWallet')`,
      [userC],
    );
    // Same amount, name and time but a different entry type is a different entry, not a duplicate.
    expect(topup.rows[0].result_status).toBe("created");
    const { rows } = await admin.query("select entry_type, from_account, to_account from public.expenses where id = $1", [income.rows[0].expense_id]);
    expect(rows[0]).toEqual({ entry_type: "income", from_account: "TEST PERSON", to_account: "Maybank" });
    await expect(
      admin.query(`select * from public.ingest_expense($1, '1.00', 'MYR', 'X', 'Other', null, 's', 'Test', now(), 'gift', null, null)`, [userC]),
    ).rejects.toThrow();
  });

  it("creates an expense and returns its id", async () => {
    const r = await ingest(admin, userA);
    expect(r.result_status).toBe("created");
    expect(r.expense_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await count(userA)).toBe(1);
  });

  it("reports a repeat within 60 seconds as a duplicate and stores nothing new", async () => {
    const first = await ingest(admin, userA, { amount: "30.00", merchant: "Dup Cafe", at: "2026-12-02T11:00:00Z" });
    const again = await ingest(admin, userA, { amount: "30.00", merchant: "Dup Cafe", at: "2026-12-02T11:00:45Z" });
    expect(again.result_status).toBe("duplicate");
    expect(again.expense_id).toBe(first.expense_id);
  });

  it("treats merchant spelling differences as the same merchant", async () => {
    const a = await ingest(admin, userA, { amount: "31.00", merchant: "McDonald's KLCC", at: "2026-12-02T12:00:00Z" });
    const b = await ingest(admin, userA, { amount: "31.00", merchant: "MCDONALDS  klcc", at: "2026-12-02T12:00:10Z" });
    expect(b.result_status).toBe("duplicate");
    expect(b.expense_id).toBe(a.expense_id);
  });

  it("allows a legitimate repeat purchase outside the window", async () => {
    await ingest(admin, userA, { amount: "9.90", merchant: "Repeat Cafe", at: "2026-12-02T13:00:00Z" });
    const later = await ingest(admin, userA, { amount: "9.90", merchant: "Repeat Cafe", at: "2026-12-02T13:05:00Z" });
    expect(later.result_status).toBe("created");
  });

  it("does not merge different amounts, currencies, merchants or users", async () => {
    const base = { amount: "5.00", merchant: "Mix Cafe", at: "2026-12-02T14:00:00Z" };
    const first = await ingest(admin, userA, base);
    expect((await ingest(admin, userA, { ...base, amount: "5.01" })).result_status).toBe("created");
    expect((await ingest(admin, userA, { ...base, currency: "SGD" })).result_status).toBe("created");
    expect((await ingest(admin, userA, { ...base, merchant: "Other Cafe" })).result_status).toBe("created");
    const other = await ingest(admin, userB, base);
    expect(other.result_status).toBe("created");
    expect(other.expense_id).not.toBe(first.expense_id);
  });

  it("is safe under concurrent identical requests: exactly one row is created", async () => {
    const at = "2026-12-02T15:00:00Z";
    const results = await Promise.all(
      Array.from({ length: 12 }, () => ingest(pool, userA, { amount: "77.77", merchant: "Race Cafe", at })),
    );
    expect(results.filter((r) => r.result_status === "created")).toHaveLength(1);
    expect(results.filter((r) => r.result_status === "duplicate")).toHaveLength(11);
    expect(new Set(results.map((r) => r.expense_id)).size).toBe(1);
    const { rows } = await admin.query(
      "select count(*)::int as n from public.expenses where user_id = $1 and merchant = 'Race Cafe'", [userA]);
    expect(rows[0].n).toBe(1);
  });

  it("rejects invalid data through the table constraints", async () => {
    await expect(ingest(admin, userA, { amount: "0", merchant: "Bad" })).rejects.toThrow(/check constraint/);
    await expect(ingest(admin, userA, { currency: "ringgit" })).rejects.toThrow(/check constraint/);
  });

  it("is not callable by app users or anonymous callers", async () => {
    for (const role of ["authenticated", "anon"]) {
      await admin.query("begin");
      await admin.query(`set local role ${role}`);
      await expect(ingest(admin, userA)).rejects.toThrow(/permission denied/);
      await admin.query("rollback");
    }
  });
});

describe("rate_limit_hit", () => {
  const key = () => `test:${randomUUID()}`;
  const hit = async (k: string, limit: number, secs: number, inc = true) =>
    (await admin.query("select public.rate_limit_hit($1, $2, $3, $4) as ok", [k, limit, secs, inc])).rows[0].ok as boolean;

  it("allows up to the limit, then blocks", async () => {
    const k = key();
    expect(await hit(k, 3, 60)).toBe(true);
    expect(await hit(k, 3, 60)).toBe(true);
    expect(await hit(k, 3, 60)).toBe(true);
    expect(await hit(k, 3, 60)).toBe(false);
  });

  it("keeps separate counters per key", async () => {
    const a = key(), b = key();
    await hit(a, 1, 60);
    expect(await hit(a, 1, 60)).toBe(false);
    expect(await hit(b, 1, 60)).toBe(true);
  });

  it("peeks without counting", async () => {
    const k = key();
    expect(await hit(k, 1, 60, false)).toBe(true);
    expect(await hit(k, 1, 60, false)).toBe(true);
    await hit(k, 1, 60);
    expect(await hit(k, 1, 60, false)).toBe(false);
  });

  it("starts a new window after it expires", async () => {
    const k = key();
    await hit(k, 1, 60);
    expect(await hit(k, 1, 60)).toBe(false);
    await admin.query("update private.rate_limits set window_start = now() - interval '2 minutes' where key = $1", [k]);
    expect(await hit(k, 1, 60)).toBe(true);
  });

  it("is not callable by app users", async () => {
    await admin.query("begin");
    await admin.query("set local role authenticated");
    await expect(admin.query("select public.rate_limit_hit('x', 1, 60)")).rejects.toThrow(/permission denied/);
    await admin.query("rollback");
  });
});
});
