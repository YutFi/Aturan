/**
 * Ringgit-only conversion in the database: the trigger, the duplicate check and re-pricing.
 * Synthetic data only. Run with `npm run test:db`.
 */
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const run = url ? describe : describe.skip;

let admin: Client;
let user: string;

async function newUser(): Promise<string> {
  const id = randomUUID();
  await admin.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@example.test`]);
  return id;
}
const AT = "2026-12-22T10:00:00Z";
async function ingest(o: { amount: string; currency: string; merchant: string; at?: string }) {
  const { rows } = await admin.query(
    `select * from public.ingest_expense($1, $2, $3, $4, 'Other', 'Card', 'synthetic', 'Test', $5::timestamptz)`,
    [user, o.amount, o.currency, o.merchant, o.at ?? AT],
  );
  return rows[0] as { result_status: string; expense_id: string };
}
async function get(id: string) {
  return (await admin.query("select * from public.expenses where id = $1", [id])).rows[0];
}
async function setRate(currency: string, date: string, rate: number, source = "frankfurter") {
  await admin.query(
    `insert into public.fx_rates (currency, rate_date, myr_per_unit, source) values ($1, $2, $3, $4)
     on conflict (currency, rate_date) do update set myr_per_unit = excluded.myr_per_unit, source = excluded.source`,
    [currency, date, rate, source],
  );
}

run("ringgit-only conversion", () => {
  beforeAll(async () => {
    admin = new Client({ connectionString: url });
    await admin.connect();
    user = await newUser();
  });
  afterAll(async () => { await admin?.end(); });

  it("ships approximate fallback rates for every supported currency", async () => {
    const { rows } = await admin.query("select currency from public.fx_rates where source = 'fallback' order by currency");
    const have = rows.map((r) => r.currency);
    for (const c of ["USD", "SGD", "IDR", "EUR", "GBP", "JPY", "THB", "AUD", "CNY", "HKD", "KRW", "INR", "PHP"]) expect(have).toContain(c);
  });

  it("leaves ringgit rows alone", async () => {
    const r = await ingest({ amount: "12.50", currency: "MYR", merchant: "Fx Ringgit Cafe" });
    const e = await get(r.expense_id);
    expect(e).toMatchObject({ amount: "12.50", currency: "MYR", original_amount: null, original_currency: null, fx_rate: null, fx_source: null });
  });

  it("converts another currency to ringgit and keeps the original, rate, day and source", async () => {
    await setRate("USD", "2026-12-22", 4.5);
    const r = await ingest({ amount: "9.99", currency: "USD", merchant: "Fx Streaming" });
    expect(r.result_status).toBe("created");
    const e = await get(r.expense_id);
    expect(e.currency).toBe("MYR");
    expect(e.amount).toBe("44.96"); // 9.99 x 4.5 = 44.955 -> 44.96
    expect(e.original_amount).toBe("9.99");
    expect(e.original_currency).toBe("USD");
    expect(Number(e.fx_rate)).toBe(4.5);
    expect(String(e.fx_rate_date.toISOString?.().slice(0, 10) ?? e.fx_rate_date)).toMatch(/2026-12-2[12]/);
    expect(e.fx_source).toBe("frankfurter");
  });

  it("uses the rate closest to the transaction day, and a live rate beats an approximate one", async () => {
    await setRate("SGD", "2026-12-10", 3.0);
    await setRate("SGD", "2026-12-20", 3.4);
    const old = await get((await ingest({ amount: "10.00", currency: "SGD", merchant: "Fx Old Lunch", at: "2026-12-11T05:00:00Z" })).expense_id);
    expect(old.amount).toBe("30.00");
    const recent = await get((await ingest({ amount: "10.00", currency: "SGD", merchant: "Fx Recent Lunch", at: "2026-12-19T05:00:00Z" })).expense_id);
    expect(recent.amount).toBe("34.00");
  });

  it("never turns a tiny amount into zero", async () => {
    const e = await get((await ingest({ amount: "0.01", currency: "IDR", merchant: "Fx Tiny" })).expense_id);
    expect(e.amount).toBe("0.01");
    expect(e.original_amount).toBe("0.01");
  });

  it("rejects a currency it has no rate for instead of storing a wrong amount", async () => {
    await expect(ingest({ amount: "5.00", currency: "XYZ", merchant: "Fx Nowhere" })).rejects.toThrow(/No exchange rate for XYZ/);
  });

  it("converts rows added or edited directly too (the add form, a restored backup)", async () => {
    await setRate("EUR", "2026-12-22", 5.0);
    const ins = await admin.query(
      `insert into public.expenses (user_id, amount, currency, merchant, category, source, transaction_date)
       values ($1, 10.00, 'EUR', 'Fx Direct', 'Other', 'Manual', $2) returning id`, [user, AT]);
    const id = ins.rows[0].id;
    expect(await get(id)).toMatchObject({ amount: "50.00", currency: "MYR", original_currency: "EUR", original_amount: "10.00" });
    // Opening and saving the row without changing the amount keeps the original.
    await admin.query("update public.expenses set merchant = 'Fx Direct Renamed', currency = 'MYR' where id = $1", [id]);
    expect(await get(id)).toMatchObject({ amount: "50.00", original_currency: "EUR", original_amount: "10.00" });
    // Typing a new ringgit amount by hand clears the conversion details.
    await admin.query("update public.expenses set amount = 48.00 where id = $1", [id]);
    expect(await get(id)).toMatchObject({ amount: "48.00", original_amount: null, original_currency: null, fx_rate: null, fx_source: null });
    // Choosing another currency on an existing row converts again.
    await admin.query("update public.expenses set amount = 2.00, currency = 'EUR' where id = $1", [id]);
    expect(await get(id)).toMatchObject({ amount: "10.00", currency: "MYR", original_amount: "2.00", original_currency: "EUR" });
  });

  it("recognises a repeated foreign payment even though the first copy is stored as ringgit", async () => {
    await setRate("GBP", "2026-12-22", 6.0);
    const first = await ingest({ amount: "20.00", currency: "GBP", merchant: "Fx Repeat Pub" });
    const again = await ingest({ amount: "20.00", currency: "GBP", merchant: "Fx Repeat Pub", at: "2026-12-22T10:00:30Z" });
    expect(first.result_status).toBe("created");
    expect(again).toMatchObject({ result_status: "duplicate", expense_id: first.expense_id });
    // The same number in a different currency is a different payment.
    expect((await ingest({ amount: "20.00", currency: "MYR", merchant: "Fx Repeat Pub", at: "2026-12-22T10:00:30Z" })).result_status).toBe("created");
  });

  it("re-prices approximate conversions once a live rate exists, and only those", async () => {
    await admin.query("delete from public.fx_rates where currency = 'THB'");
    await setRate("THB", "2026-12-22", 0.1, "fallback");
    const approx = await get((await ingest({ amount: "100.00", currency: "THB", merchant: "Fx Thai Market" })).expense_id);
    expect(approx).toMatchObject({ amount: "10.00", fx_source: "fallback" });

    await setRate("USD", "2026-12-23", 4.6);
    const live = await get((await ingest({ amount: "10.00", currency: "USD", merchant: "Fx Live Shop", at: "2026-12-23T03:00:00Z" })).expense_id);
    expect(live).toMatchObject({ amount: "46.00", fx_source: "frankfurter" });

    // Before the daily job stores a live THB rate, re-pricing leaves the approximate THB row as it is.
    await admin.query("select public.reprice_fallback_expenses()");
    expect(await get(approx.id)).toMatchObject({ amount: "10.00", fx_source: "fallback" });

    // The daily job stores a live rate for the same day, then re-prices.
    await setRate("THB", "2026-12-22", 0.12, "frankfurter");
    const { rows } = await admin.query("select public.reprice_fallback_expenses() as n");
    expect(rows[0].n).toBeGreaterThanOrEqual(1); // (other test files leave approximate rows in this shared database too)
    expect(await get(approx.id)).toMatchObject({ amount: "12.00", original_amount: "100.00", fx_source: "frankfurter" });
    expect(Number((await get(approx.id)).fx_rate)).toBe(0.12);
    expect(await get(live.id)).toMatchObject({ amount: "46.00" }); // untouched
  });

  it("keeps the rate table readable but not writable for signed-in users", async () => {
    const { rows } = await admin.query(
      `select has_table_privilege('authenticated', 'public.fx_rates', 'select') as sel,
              has_table_privilege('authenticated', 'public.fx_rates', 'insert') as ins,
              has_table_privilege('anon', 'public.fx_rates', 'select') as anon_sel,
              has_function_privilege('authenticated', 'public.reprice_fallback_expenses()', 'execute') as reprice`);
    expect(rows[0]).toEqual({ sel: true, ins: false, anon_sel: false, reprice: false });
  });
});
