/**
 * Income tax figures: row level security and the checks on the table. Run with `npm run test:db`.
 * All data here is synthetic.
 */
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const run = url ? describe : describe.skip;

type Role = "anon" | "authenticated";

let db: Client;
let userA: string;
let userB: string;

async function createUser(email: string): Promise<string> {
  const id = randomUUID();
  await db.query("insert into auth.users (id, email) values ($1, $2)", [id, email]);
  return id;
}

async function as<T extends Record<string, unknown> = Record<string, unknown>>(role: Role, userId: string | null, sql: string, params: unknown[] = []) {
  await db.query("begin");
  try {
    await db.query(`set local role ${role}`);
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(userId ? { sub: userId, role } : { role })]);
    const result = await db.query<T>(sql, params);
    await db.query("commit");
    return result;
  } catch (error) {
    await db.query("rollback");
    throw error;
  }
}

const insertRow = `insert into public.tax_profiles (ya, income, tax_paid) values ($1, $2, $3)
  returning user_id, ya, zakat, spouse, kids, claims, filing_type, reminders_on, filed, deadline`;

run("tax profiles", () => {
  beforeAll(async () => {
    db = new Client({ connectionString: url });
    await db.connect();
    userA = await createUser(`tax-a-${randomUUID()}@example.test`);
    userB = await createUser(`tax-b-${randomUUID()}@example.test`);
  });

  afterAll(async () => {
    await db?.end();
  });

  it("saves figures for the signed-in user with sensible defaults", async () => {
    const { rows } = await as("authenticated", userA, insertRow, [2026, "84000.00", "3000.00"]);
    expect(rows[0]).toMatchObject({ user_id: userA, ya: 2026, zakat: "0.00", spouse: false, kids: 0, claims: {}, filing_type: "employment", reminders_on: true, filed: false, deadline: null });
  });

  it("keeps each person's figures private", async () => {
    await as("authenticated", userB, insertRow, [2026, "12345.00", "0"]);
    const a = await as("authenticated", userA, "select income from public.tax_profiles");
    expect(a.rows.map((r) => r.income)).toEqual(["84000.00"]);
    const sneaky = await as("authenticated", userA, "update public.tax_profiles set income = 1 where income = 12345");
    expect(sneaky.rowCount).toBe(0);
    const del = await as("authenticated", userA, "delete from public.tax_profiles where income = 12345");
    expect(del.rowCount).toBe(0);
  });

  it("does not let anyone save for someone else or move a row", async () => {
    await expect(as("authenticated", userA, "insert into public.tax_profiles (user_id, ya) values ($1, 2025)", [userB])).rejects.toThrow(/row-level security/);
    await expect(as("authenticated", userA, "update public.tax_profiles set user_id = $1", [userB])).rejects.toThrow(/permission denied/);
    await expect(as("authenticated", userA, "update public.tax_profiles set ya = 2030")).rejects.toThrow(/permission denied/);
  });

  it("gives signed-out visitors nothing", async () => {
    await expect(as("anon", null, "select * from public.tax_profiles")).rejects.toThrow(/permission denied/);
  });

  it("allows one row per year, and an upsert updates it", async () => {
    await expect(as("authenticated", userA, insertRow, [2026, "1.00", "0"])).rejects.toThrow(/duplicate key/);
    await as("authenticated", userA,
      `insert into public.tax_profiles (ya, income, filed) values (2026, 90000, true)
       on conflict (user_id, ya) do update set income = excluded.income, filed = excluded.filed`);
    const { rows } = await as("authenticated", userA, "select income, filed from public.tax_profiles where ya = 2026");
    expect(rows).toEqual([{ income: "90000.00", filed: true }]);
  });

  it("rejects bad values", async () => {
    await expect(as("authenticated", userA, insertRow, [2026 - 5, "1", "0"])).rejects.toThrow(/check constraint/);
    await expect(as("authenticated", userA, insertRow, [2027, "-1", "0"])).rejects.toThrow(/check constraint/);
    await expect(as("authenticated", userA, "insert into public.tax_profiles (ya, kids) values (2027, 31)")).rejects.toThrow(/check constraint/);
    await expect(as("authenticated", userA, "insert into public.tax_profiles (ya, filing_type) values (2027, 'paper')")).rejects.toThrow(/check constraint/);
    await expect(as("authenticated", userA, "insert into public.tax_profiles (ya, claims) values (2027, '[1]')")).rejects.toThrow(/check constraint/);
  });

  it("is removed with the account", async () => {
    await db.query("delete from auth.users where id = $1", [userB]);
    const { rows } = await db.query("select count(*)::int as n from public.tax_profiles where user_id = $1", [userB]);
    expect(rows[0].n).toBe(0);
  });
});
