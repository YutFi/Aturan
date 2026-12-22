/**
 * Learned category rules: row level security and the checks on the table. Run with `npm run test:db`.
 * All data here is synthetic.
 */
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const run = url ? describe : describe.skip;

type Role = "anon" | "authenticated" | "service_role";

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

// The same statement PostgREST runs for supabase-js .upsert(..., { onConflict: "user_id,kind,key" }).
const upsert = `insert into public.category_rules (kind, key, category, hits) values ($1, $2, $3, $4)
  on conflict (user_id, kind, key) do update set kind = excluded.kind, key = excluded.key, category = excluded.category, hits = excluded.hits
  returning id, user_id, hits`;

run("category rules", () => {
  beforeAll(async () => {
    db = new Client({ connectionString: url });
    await db.connect();
    userA = await createUser(`rules-a-${randomUUID()}@example.test`);
    userB = await createUser(`rules-b-${randomUUID()}@example.test`);
  });

  afterAll(async () => {
    await db?.end();
  });

  it("lets a person save a rule, owned by them, and update it by saving again", async () => {
    const first = await as("authenticated", userA, upsert, ["merchant", "demo noodle house", "Groceries", 1]);
    expect(first.rows[0].user_id).toBe(userA);
    const again = await as("authenticated", userA, upsert, ["merchant", "demo noodle house", "Food & Drink", 2]);
    expect(again.rows[0].id).toBe(first.rows[0].id);
    const rows = await as("authenticated", userA, "select category, hits from public.category_rules where key = 'demo noodle house'");
    expect(rows.rows).toEqual([{ category: "Food & Drink", hits: 2 }]);
  });

  it("keeps one person's rules away from another", async () => {
    await as("authenticated", userA, upsert, ["keyword", "secretword", "Shopping", 2]);
    const seen = await as("authenticated", userB, "select * from public.category_rules where key = 'secretword'");
    expect(seen.rows).toEqual([]);
    const changed = await as("authenticated", userB, "update public.category_rules set category = 'Other' where key = 'secretword' returning id");
    expect(changed.rows).toEqual([]);
    const removed = await as("authenticated", userB, "delete from public.category_rules where key = 'secretword' returning id");
    expect(removed.rows).toEqual([]);
    const still = await as("authenticated", userA, "select category from public.category_rules where key = 'secretword'");
    expect(still.rows).toEqual([{ category: "Shopping" }]);
  });

  it("does not let a person write a rule for someone else, or move one", async () => {
    await expect(as("authenticated", userA, "insert into public.category_rules (user_id, kind, key, category) values ($1, 'merchant', 'forged', 'Other')", [userB])).rejects.toThrow();
    await expect(as("authenticated", userA, "update public.category_rules set user_id = $1 where key = 'secretword'", [userB])).rejects.toThrow();
  });

  it("rejects bad values", async () => {
    await expect(as("authenticated", userA, upsert, ["merchant", "x", "Gambling", 1])).rejects.toThrow();
    await expect(as("authenticated", userA, upsert, ["other", "x", "Other", 1])).rejects.toThrow();
    await expect(as("authenticated", userA, upsert, ["merchant", "x", "Other", 0])).rejects.toThrow();
    await expect(as("authenticated", userA, upsert, ["merchant", "x", "Other", 11])).rejects.toThrow();
    await expect(as("authenticated", userA, upsert, ["merchant", "", "Other", 1])).rejects.toThrow();
  });

  it("lets a person forget a rule", async () => {
    await as("authenticated", userA, upsert, ["keyword", "forgetme", "Fuel", 2]);
    const gone = await as("authenticated", userA, "delete from public.category_rules where key = 'forgetme' returning id");
    expect(gone.rows).toHaveLength(1);
  });

  it("is invisible to signed-out visitors and readable by the server role", async () => {
    await expect(as("anon", null, "select * from public.category_rules")).rejects.toThrow();
    const all = await as("service_role", null, "select user_id from public.category_rules where user_id = $1", [userA]);
    expect(all.rows.length).toBeGreaterThan(0);
  });

  it("is removed with the account", async () => {
    const id = await createUser(`rules-gone-${randomUUID()}@example.test`);
    await as("authenticated", id, upsert, ["merchant", "gone shop", "Other", 1]);
    await db.query("delete from auth.users where id = $1", [id]);
    const left = await db.query("select 1 from public.category_rules where user_id = $1", [id]);
    expect(left.rowCount).toBe(0);
  });
});
