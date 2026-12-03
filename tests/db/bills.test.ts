/**
 * Recurring bills: row level security and the checks on the table. Run with `npm run test:db`.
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

const insertBill = `insert into public.recurring_bills (name, match_key, amount, next_due)
  values ($1, $2, $3, '2026-12-05') returning id, user_id, currency, category, frequency, remind_days, status`;

run("recurring bills", () => {
  beforeAll(async () => {
    db = new Client({ connectionString: url });
    await db.connect();
    userA = await createUser(`bills-a-${randomUUID()}@example.test`);
    userB = await createUser(`bills-b-${randomUUID()}@example.test`);
  });

  afterAll(async () => {
    await db?.end();
  });

  it("saves a bill for the signed-in user with friendly defaults", async () => {
    const { rows } = await as("authenticated", userA, insertBill, ["Demo Fibre", "demo fibre", "129.00"]);
    expect(rows[0]).toMatchObject({ user_id: userA, currency: "MYR", category: "Bills & Utilities", frequency: "monthly", remind_days: 3, status: "active" });
  });

  it("keeps each person's bills private", async () => {
    await as("authenticated", userB, insertBill, ["Demo Phone", null, "58.00"]);
    const a = await as("authenticated", userA, "select name from public.recurring_bills");
    expect(a.rows.map((r) => r.name)).toEqual(["Demo Fibre"]);
    const sneaky = await as("authenticated", userA, "update public.recurring_bills set amount = 1 where name = 'Demo Phone'");
    expect(sneaky.rowCount).toBe(0);
    const del = await as("authenticated", userA, "delete from public.recurring_bills where name = 'Demo Phone'");
    expect(del.rowCount).toBe(0);
  });

  it("does not let anyone save a bill for someone else or move one to another user", async () => {
    await expect(as("authenticated", userA,
      "insert into public.recurring_bills (user_id, name, amount, next_due) values ($1, 'X', 1, '2026-12-01')", [userB]))
      .rejects.toThrow(/row-level security/);
    await expect(as("authenticated", userA, "update public.recurring_bills set user_id = $1", [userB]))
      .rejects.toThrow(/permission denied/);
  });

  it("gives signed-out visitors nothing", async () => {
    await expect(as("anon", null, "select * from public.recurring_bills")).rejects.toThrow(/permission denied/);
  });

  it("lets the owner update and remove their own bill", async () => {
    const upd = await as("authenticated", userA, "update public.recurring_bills set next_due = '2027-01-05', status = 'active' where name = 'Demo Fibre'");
    expect(upd.rowCount).toBe(1);
    const del = await as("authenticated", userA, "delete from public.recurring_bills where name = 'Demo Fibre'");
    expect(del.rowCount).toBe(1);
  });

  it("rejects bad values and duplicate suggestions", async () => {
    await expect(as("authenticated", userA, insertBill, ["  ", null, "10.00"])).rejects.toThrow(/check constraint/);
    await expect(as("authenticated", userA, insertBill, ["Zero", null, "0"])).rejects.toThrow(/check constraint/);
    await expect(as("authenticated", userA,
      "insert into public.recurring_bills (name, amount, next_due, frequency) values ('X', 1, '2026-12-01', 'daily')"))
      .rejects.toThrow(/check constraint/);
    await as("authenticated", userA, insertBill, ["Demo Stream", "demo stream", "39.90"]);
    await expect(as("authenticated", userA, insertBill, ["Demo Stream again", "demo stream", "39.90"])).rejects.toThrow(/duplicate key/);
    // Bills added by hand have no merchant to match, so any number of them is fine.
    await as("authenticated", userA, insertBill, ["Rent", null, "900.00"]);
    await as("authenticated", userA, insertBill, ["Rent parking", null, "50.00"]);
  });

  it("is removed with the account", async () => {
    await db.query("delete from auth.users where id = $1", [userB]);
    const { rows } = await db.query("select count(*)::int as n from public.recurring_bills where user_id = $1", [userB]);
    expect(rows[0].n).toBe(0);
  });
});
