/**
 * Database isolation tests. Run with `npm run test:db`, which starts a throwaway
 * PostgreSQL, applies tests/db/supabase-stub.sql and every migration, then runs this file.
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

/** Runs `sql` in its own transaction as the given role/user, like a PostgREST request. */
async function as<T extends Record<string, unknown> = Record<string, unknown>>(
  role: Role,
  userId: string | null,
  sql: string,
  params: unknown[] = [],
) {
  await db.query("begin");
  try {
    await db.query(`set local role ${role}`);
    const claims = JSON.stringify(userId ? { sub: userId, role } : { role });
    await db.query("select set_config('request.jwt.claims', $1, true)", [claims]);
    const result = await db.query<T>(sql, params);
    await db.query("commit");
    return result;
  } catch (error) {
    await db.query("rollback");
    throw error;
  }
}

const insertExpense = `insert into public.expenses (amount, currency, merchant, category, source)
  values ($1, 'MYR', $2, 'Food & Drink', 'manual') returning id, user_id`;

run("database foundation", () => {
  beforeAll(async () => {
    db = new Client({ connectionString: url });
    await db.connect();
    userA = await createUser(`a-${randomUUID()}@example.test`);
    userB = await createUser(`b-${randomUUID()}@example.test`);
  });

  afterAll(async () => {
    await db?.end();
  });

  describe("profiles", () => {
    it("creates a profile automatically on sign-up, with MYR default", async () => {
      const { rows } = await db.query("select * from public.profiles where id = $1", [userA]);
      expect(rows).toHaveLength(1);
      expect(rows[0].default_currency).toBe("MYR");
      expect(rows[0].timezone).toBe("Asia/Kuala_Lumpur");
    });

    it("lets a user read only their own profile", async () => {
      const { rows } = await as("authenticated", userA, "select id from public.profiles");
      expect(rows.map((r) => r.id)).toEqual([userA]);
    });

    it("lets a user change preferences but not their id or email", async () => {
      const ok = await as("authenticated", userA,
        "update public.profiles set default_currency = 'SGD' where id = $1", [userA]);
      expect(ok.rowCount).toBe(1);
      await expect(as("authenticated", userA,
        "update public.profiles set email = 'x@example.test' where id = $1", [userA]))
        .rejects.toThrow(/permission denied/);
      await as("authenticated", userA,
        "update public.profiles set default_currency = 'MYR' where id = $1", [userA]);
    });

    it("cannot update another user's profile", async () => {
      const res = await as("authenticated", userA,
        "update public.profiles set default_currency = 'USD' where id = $1", [userB]);
      expect(res.rowCount).toBe(0);
    });

    it("rejects invalid currency codes", async () => {
      await expect(as("authenticated", userA,
        "update public.profiles set default_currency = 'rm' where id = $1", [userA]))
        .rejects.toThrow(/check constraint/);
    });

    it("hides profiles from anonymous requests", async () => {
      await expect(as("anon", null, "select * from public.profiles"))
        .rejects.toThrow(/permission denied/);
    });
  });

  describe("expenses isolation", () => {
    let expenseA: string;

    beforeAll(async () => {
      const { rows } = await as("authenticated", userA, insertExpense, ["25.90", "Synthetic Cafe"]);
      expenseA = rows[0].id as string;
    });

    it("fills user_id from the session, not the client", async () => {
      const { rows } = await as("authenticated", userA, "select user_id from public.expenses where id = $1", [expenseA]);
      expect(rows[0].user_id).toBe(userA);
    });

    it("refuses an insert that claims another user's id", async () => {
      await expect(as("authenticated", userB,
        `insert into public.expenses (user_id, amount, merchant) values ($1, 10, 'Spoof')`, [userA]))
        .rejects.toThrow(/row-level security/);
    });

    it("does not show user A's expenses to user B", async () => {
      const { rows } = await as("authenticated", userB, "select id from public.expenses");
      expect(rows.map((r) => r.id)).not.toContain(expenseA);
    });

    it("does not let user B update or delete user A's expense", async () => {
      const upd = await as("authenticated", userB, "update public.expenses set amount = 1 where id = $1", [expenseA]);
      const del = await as("authenticated", userB, "delete from public.expenses where id = $1", [expenseA]);
      expect(upd.rowCount).toBe(0);
      expect(del.rowCount).toBe(0);
      const { rows } = await db.query("select amount from public.expenses where id = $1", [expenseA]);
      expect(rows[0].amount).toBe("25.90");
    });

    it("does not let a user move an expense to another user", async () => {
      await expect(as("authenticated", userA,
        "update public.expenses set user_id = $1 where id = $2", [userB, expenseA]))
        .rejects.toThrow(/permission denied/);
    });

    it("supports full CRUD for the owner", async () => {
      const created = await as("authenticated", userA, insertExpense, ["14.90", "Synthetic Bakery"]);
      const id = created.rows[0].id as string;
      const upd = await as("authenticated", userA,
        "update public.expenses set amount = 15.50, category = 'Groceries' where id = $1", [id]);
      expect(upd.rowCount).toBe(1);
      const read = await as("authenticated", userA, "select amount, category from public.expenses where id = $1", [id]);
      expect(read.rows[0]).toMatchObject({ amount: "15.50", category: "Groceries" });
      const del = await as("authenticated", userA, "delete from public.expenses where id = $1", [id]);
      expect(del.rowCount).toBe(1);
    });

    it("enforces amount, category and currency constraints", async () => {
      await expect(as("authenticated", userA, insertExpense, ["0", "Zero"])).rejects.toThrow(/check constraint/);
      await expect(as("authenticated", userA,
        `insert into public.expenses (amount, merchant, category) values (5, 'X', 'Gambling')`))
        .rejects.toThrow(/check constraint/);
      await expect(as("authenticated", userA,
        `insert into public.expenses (amount, merchant, currency) values (5, 'X', 'ringgit')`))
        .rejects.toThrow(/check constraint/);
    });

    it("normalises merchant names for duplicate detection", async () => {
      const { rows } = await db.query("select merchant_normalized from public.expenses where id = $1", [expenseA]);
      expect(rows[0].merchant_normalized).toBe("syntheticcafe");
    });

    it("blocks anonymous access", async () => {
      await expect(as("anon", null, "select * from public.expenses")).rejects.toThrow(/permission denied/);
    });
  });

  describe("budgets isolation", () => {
    it("lets each user manage only their own budgets", async () => {
      const created = await as("authenticated", userA,
        `insert into public.budgets (category, amount) values ('Food & Drink', 600) returning id`);
      const id = created.rows[0].id as string;

      const seenByB = await as("authenticated", userB, "select id from public.budgets");
      expect(seenByB.rows.map((r) => r.id)).not.toContain(id);
      const updByB = await as("authenticated", userB, "update public.budgets set amount = 1 where id = $1", [id]);
      expect(updByB.rowCount).toBe(0);

      const upd = await as("authenticated", userA, "update public.budgets set amount = 650 where id = $1", [id]);
      expect(upd.rowCount).toBe(1);
      await expect(as("authenticated", userA,
        `insert into public.budgets (category, amount) values ('Food & Drink', 100)`))
        .rejects.toThrow(/duplicate key/);
      const del = await as("authenticated", userA, "delete from public.budgets where id = $1", [id]);
      expect(del.rowCount).toBe(1);
    });
  });

  describe("webhook secrets", () => {
    it("keeps the secrets table unreachable for app users", async () => {
      await expect(as("authenticated", userA, "select * from private.webhook_secrets"))
        .rejects.toThrow(/permission denied/);
      await expect(as("anon", null, "select * from private.webhook_secrets"))
        .rejects.toThrow(/permission denied/);
    });

    it("generates, rotates and resolves secrets without storing them in plain text", async () => {
      const before = await as("authenticated", userA, "select * from public.webhook_secret_status()");
      expect(before.rows[0].has_secret).toBe(false);

      const first = (await as("authenticated", userA, "select public.rotate_webhook_secret() as s")).rows[0].s as string;
      expect(first).toMatch(/^atr_[0-9a-f]{64}$/);

      const stored = await db.query("select secret_hash from private.webhook_secrets where user_id = $1", [userA]);
      expect(stored.rows[0].secret_hash).not.toContain(first.slice(4));

      const status = await as("authenticated", userA, "select * from public.webhook_secret_status()");
      expect(status.rows[0]).toMatchObject({ has_secret: true, secret_hint: first.slice(-4) });

      const resolved = await as("service_role", null, "select public.resolve_webhook_secret($1) as uid", [first]);
      expect(resolved.rows[0].uid).toBe(userA);

      const second = (await as("authenticated", userA, "select public.rotate_webhook_secret() as s")).rows[0].s as string;
      expect(second).not.toBe(first);
      const old = await as("service_role", null, "select public.resolve_webhook_secret($1) as uid", [first]);
      expect(old.rows[0].uid).toBeNull();
    });

    it("does not let app users or anonymous callers resolve secrets", async () => {
      await expect(as("authenticated", userB, "select public.resolve_webhook_secret('atr_x')"))
        .rejects.toThrow(/permission denied/);
      await expect(as("anon", null, "select public.resolve_webhook_secret('atr_x')"))
        .rejects.toThrow(/permission denied/);
    });

    it("refuses to rotate a secret without a signed-in user", async () => {
      await expect(as("anon", null, "select public.rotate_webhook_secret()"))
        .rejects.toThrow(/permission denied/);
    });

    it("gives user B their own separate secret", async () => {
      const b = (await as("authenticated", userB, "select public.rotate_webhook_secret() as s")).rows[0].s as string;
      const resolved = await as("service_role", null, "select public.resolve_webhook_secret($1) as uid", [b]);
      expect(resolved.rows[0].uid).toBe(userB);
    });
  });

  describe("account deletion", () => {
    it("removes the profile, expenses, budgets and secret with the auth user", async () => {
      const temp = await createUser(`c-${randomUUID()}@example.test`);
      await as("authenticated", temp, insertExpense, ["9.90", "Synthetic Shop"]);
      await as("authenticated", temp, `insert into public.budgets (category, amount) values ('Overall', 1000)`);
      await as("authenticated", temp, "select public.rotate_webhook_secret()");

      await db.query("delete from auth.users where id = $1", [temp]);

      const counts = await db.query(
        `select
           (select count(*) from public.profiles where id = $1)::int as profiles,
           (select count(*) from public.expenses where user_id = $1)::int as expenses,
           (select count(*) from public.budgets where user_id = $1)::int as budgets,
           (select count(*) from private.webhook_secrets where user_id = $1)::int as secrets`,
        [temp],
      );
      expect(counts.rows[0]).toEqual({ profiles: 0, expenses: 0, budgets: 0, secrets: 0 });
    });
  });

  describe("AutoTrack onboarding", () => {
    let a: string;
    let b: string;
    beforeAll(async () => {
      a = await createUser(`at-a-${randomUUID()}@example.test`);
      b = await createUser(`at-b-${randomUUID()}@example.test`);
      await as("authenticated", a, "insert into public.autotrack_setups (user_id) values ($1)", [a]);
      await as("authenticated", b, "insert into public.autotrack_setups (user_id) values ($1)", [b]);
    });

    const ingest = (user: string, merchant: string, source: string) =>
      as("service_role", null, "select * from public.ingest_expense($1, 1, 'MYR', $2, 'Other', null, 'x', $3, now())", [user, merchant, source]);

    it("lets people read and change only their own row", async () => {
      await as("authenticated", a, "update public.autotrack_setups set banks = array['maybank'], current_step = 3 where user_id = $1", [a]);
      const mine = await as("authenticated", a, "select user_id, banks from public.autotrack_setups");
      expect(mine.rows).toEqual([{ user_id: a, banks: ["maybank"] }]);
      await as("authenticated", a, "update public.autotrack_setups set banks = array['cimb'] where user_id = $1", [b]);
      const theirs = await as("service_role", null, "select banks from public.autotrack_setups where user_id = $1", [b]);
      expect(theirs.rows[0].banks).toEqual([]);
    });

    it("refuses a row for someone else, a moved row and anonymous access", async () => {
      await expect(as("authenticated", a, "insert into public.autotrack_setups (user_id) values ($1)", [b])).rejects.toThrow();
      await expect(as("authenticated", a, "update public.autotrack_setups set user_id = $1 where user_id = $2", [b, a])).rejects.toThrow(/permission denied/);
      await expect(as("anon", null, "select * from public.autotrack_setups")).rejects.toThrow(/permission denied/);
    });

    it("never lets an app user write the verification themselves", async () => {
      await expect(as("authenticated", a, "update public.autotrack_setups set verified_at = now() where user_id = $1", [a])).rejects.toThrow(/permission denied/);
    });

    it("verifies only when a real ingested message carries the code", async () => {
      await as("authenticated", a, "update public.autotrack_setups set test_code = 'K7P3QX', test_started_at = now() - interval '1 minute' where user_id = $1", [a]);
      expect((await as("authenticated", a, "select public.autotrack_verify('K7P3QX') as ok")).rows[0].ok).toBe(false);

      // A hand-added expense with the code does not count.
      await as("authenticated", a, "insert into public.expenses (amount, merchant, source) values (2, 'Aturan Test K7P3QX', 'Manual')");
      expect((await as("authenticated", a, "select public.autotrack_verify('K7P3QX') as ok")).rows[0].ok).toBe(false);

      // Someone else's message does not count for this person.
      await ingest(b, "Aturan Test K7P3QX", "Shortcut");
      expect((await as("authenticated", a, "select public.autotrack_verify('K7P3QX') as ok")).rows[0].ok).toBe(false);

      // A wrong code from the right person does not count either.
      await ingest(a, "Aturan Test K7P3QX", "Shortcut");
      expect((await as("authenticated", a, "select public.autotrack_verify('ZZZZZZ') as ok")).rows[0].ok).toBe(false);

      expect((await as("authenticated", a, "select public.autotrack_verify('k7p3qx') as ok")).rows[0].ok).toBe(true);
      const row = await as("authenticated", a, "select verified_at from public.autotrack_setups where user_id = $1", [a]);
      expect(row.rows[0].verified_at).not.toBeNull();
    });

    it("keeps the verify and stats functions away from anonymous callers", async () => {
      await expect(as("anon", null, "select public.autotrack_verify('K7P3QX')")).rejects.toThrow(/permission denied/);
      await expect(as("anon", null, "select * from public.autotrack_stats()")).rejects.toThrow(/permission denied/);
    });

    it("counts only automatically captured payments", async () => {
      const stats = await as("authenticated", a, "select captured_count::int as n, last_captured_at from public.autotrack_stats()");
      expect(stats.rows[0].n).toBe(1);
      expect(stats.rows[0].last_captured_at).not.toBeNull();
    });
  });
});
