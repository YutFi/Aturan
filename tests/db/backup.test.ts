/**
 * Database tests for Phase 6: the safety rules live in SQL, so they are tested in SQL.
 * Synthetic data only. Run with `npm run test:db`.
 */
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const run = url ? describe : describe.skip;

type Role = "anon" | "authenticated" | "service_role";
let db: Client;

async function createUser(): Promise<string> {
  const id = randomUUID();
  await db.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@example.test`]);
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

/** Inserts an expense that is `daysAgo` days old (both transaction and creation time). */
async function addExpense(user: string, daysAgo: number, merchant = "Synthetic Cafe") {
  const { rows } = await db.query(
    `insert into public.expenses (user_id, amount, currency, merchant, category, source, transaction_date, created_at, updated_at)
     values ($1, 10, 'MYR', $2, 'Food & Drink', 'Test', now() - make_interval(days => $3), now() - make_interval(days => $3), now() - make_interval(days => $3))
     returning id, updated_at::text as updated_at`,
    [user, merchant, daysAgo],
  );
  return rows[0] as { id: string; updated_at: string };
}

// updated_at is passed through as text, exactly as the database returned it (microsecond precision).
const items = (rows: Array<{ id: string; updated_at: string }>) => JSON.stringify(rows.map((r) => ({ id: r.id, updated_at: r.updated_at })));
const count = async (user: string) => Number((await db.query("select count(*) from public.expenses where user_id = $1", [user])).rows[0].count);

async function verifiedRun(user: string, period: string) {
  await db.query("select public.claim_backup_run($1, $2)", [user, period]);
  await db.query("update public.backup_runs set status = 'verified', verified_at = now() where user_id = $1 and period = $2", [user, period]);
}

run("Phase 6: backup, archive register and verified purge", () => {
  let A: string;
  let B: string;

  beforeAll(async () => {
    db = new Client({ connectionString: url });
    await db.connect();
    A = await createUser();
    B = await createUser();
  });
  afterAll(async () => {
    await db?.end();
  });

  describe("purge_archived_expenses", () => {
    it("deletes nothing when no archive entry exists", async () => {
      const u = await createUser();
      await addExpense(u, 90);
      const { rows } = await db.query("select * from public.purge_archived_expenses($1)", [u]);
      expect(rows).toEqual([]);
      expect(await count(u)).toBe(1);
    });

    it("refuses to register an archive for a month whose backup is not verified", async () => {
      const u = await createUser();
      const e = await addExpense(u, 90);
      await db.query("select public.claim_backup_run($1, '2026-09')", [u]); // running, not verified
      await expect(db.query("select public.register_verified_archive($1, '2026-09', $2::jsonb)", [u, items([e])])).rejects.toThrow(/not verified/);
    });

    it("deletes only verified, unchanged records older than 60 days, and keeps recent ones", async () => {
      const u = await createUser();
      const old1 = await addExpense(u, 90);
      const old2 = await addExpense(u, 70);
      const recent = await addExpense(u, 10);
      const unlisted = await addExpense(u, 80); // old but never archived
      await verifiedRun(u, "2026-09");
      const reg = await db.query("select public.register_verified_archive($1, '2026-09', $2::jsonb) as n", [u, items([old1, old2, recent])]);
      expect(reg.rows[0].n).toBe(3);

      const dry = await db.query("select * from public.purge_archived_expenses($1, null, true)", [u]);
      expect(dry.rows).toEqual([{ period: "2026-09", affected: 2 }]);
      expect(await count(u)).toBe(4); // a dry run deletes nothing

      const { rows } = await db.query("select * from public.purge_archived_expenses($1)", [u]);
      expect(rows).toEqual([{ period: "2026-09", affected: 2 }]);
      const left = (await db.query("select id from public.expenses where user_id = $1", [u])).rows.map((r) => r.id);
      expect(left.sort()).toEqual([recent.id, unlisted.id].sort());

      const again = await db.query("select * from public.purge_archived_expenses($1)", [u]);
      expect(again.rows).toEqual([]); // second run is a no-op
    });

    it("cannot be made to delete sooner than 60 days", async () => {
      const u = await createUser();
      const e = await addExpense(u, 20);
      await verifiedRun(u, "2026-11");
      await db.query("select public.register_verified_archive($1, '2026-11', $2::jsonb)", [u, items([e])]);
      const { rows } = await db.query("select * from public.purge_archived_expenses($1, now())", [u]);
      expect(rows).toEqual([]);
      expect(await count(u)).toBe(1);
    });

    it("keeps a record that was edited after it was archived", async () => {
      const u = await createUser();
      const e = await addExpense(u, 90);
      await verifiedRun(u, "2026-09");
      await db.query("select public.register_verified_archive($1, '2026-09', $2::jsonb)", [u, items([e])]);
      await db.query("update public.expenses set merchant = 'Edited Later' where id = $1", [e.id]); // trigger bumps updated_at
      const { rows } = await db.query("select * from public.purge_archived_expenses($1)", [u]);
      expect(rows).toEqual([]);
      expect(await count(u)).toBe(1);
    });

    it("stops deleting a month as soon as its backup is no longer verified", async () => {
      const u = await createUser();
      const e = await addExpense(u, 90);
      await verifiedRun(u, "2026-09");
      await db.query("select public.register_verified_archive($1, '2026-09', $2::jsonb)", [u, items([e])]);
      await db.query("update public.backup_runs set status = 'failed' where user_id = $1", [u]);
      expect((await db.query("select * from public.purge_archived_expenses($1)", [u])).rows).toEqual([]);
      expect(await count(u)).toBe(1);
    });

    it("keeps a restored record for 60 days after it was added back", async () => {
      const u = await createUser();
      const { rows: r } = await db.query(
        `insert into public.expenses (user_id, amount, merchant, category, source, transaction_date)
         values ($1, 10, 'Restored', 'Other', 'Restore', now() - interval '120 days') returning id, updated_at::text as updated_at`, [u]);
      await verifiedRun(u, "2026-08");
      await db.query("select public.register_verified_archive($1, '2026-08', $2::jsonb)", [u, items([r[0]])]);
      expect((await db.query("select * from public.purge_archived_expenses($1)", [u])).rows).toEqual([]);
      expect(await count(u)).toBe(1);
    });

    it("never touches another user's records, even if their ids are passed", async () => {
      const u1 = await createUser();
      const u2 = await createUser();
      const mine = await addExpense(u1, 90);
      const theirs = await addExpense(u2, 90);
      await verifiedRun(u1, "2026-09");
      const reg = await db.query("select public.register_verified_archive($1, '2026-09', $2::jsonb) as n", [u1, items([mine, theirs])]);
      expect(reg.rows[0].n).toBe(1); // the other user's id is ignored
      await db.query("select * from public.purge_archived_expenses($1)", [u1]);
      expect(await count(u2)).toBe(1);
    });

    it("is only callable by the service role", async () => {
      await expect(as("authenticated", A, "select * from public.purge_archived_expenses($1)", [A])).rejects.toThrow(/permission denied/);
      await expect(as("anon", null, "select * from public.purge_archived_expenses($1)", [A])).rejects.toThrow(/permission denied/);
      await expect(as("authenticated", A, "select public.register_verified_archive($1, '2026-09', '[]')", [A])).rejects.toThrow(/permission denied/);
      await expect(as("authenticated", A, "select public.claim_backup_run($1, '2026-09')", [A])).rejects.toThrow(/permission denied/);
    });
  });

  describe("claim_backup_run", () => {
    it("lets only one overlapping run claim a month, and allows a retry after it finishes", async () => {
      const u = await createUser();
      expect((await db.query("select public.claim_backup_run($1, '2026-09') as ok", [u])).rows[0].ok).toBe(true);
      expect((await db.query("select public.claim_backup_run($1, '2026-09') as ok", [u])).rows[0].ok).toBe(false);
      await db.query("update public.backup_runs set status = 'failed' where user_id = $1", [u]);
      expect((await db.query("select public.claim_backup_run($1, '2026-09') as ok", [u])).rows[0].ok).toBe(true);
      expect((await db.query("select attempts from public.backup_runs where user_id = $1", [u])).rows[0].attempts).toBe(2);
    });

    it("reclaims a run that has been stuck for over 10 minutes", async () => {
      const u = await createUser();
      await db.query("select public.claim_backup_run($1, '2026-09')", [u]);
      await db.query("update public.backup_runs set started_at = now() - interval '11 minutes' where user_id = $1", [u]);
      expect((await db.query("select public.claim_backup_run($1, '2026-09') as ok", [u])).rows[0].ok).toBe(true);
    });

    it("keeps one row per user and month", async () => {
      const u = await createUser();
      await db.query("select public.claim_backup_run($1, '2026-09')", [u]);
      await expect(db.query("insert into public.backup_runs (user_id, period) values ($1, '2026-09')", [u])).rejects.toThrow(/duplicate key/);
      await expect(db.query("select public.claim_backup_run($1, 'September')", [u])).rejects.toThrow(/check constraint/);
    });
  });

  describe("backup_candidate_months and retention_summary", () => {
    it("lists months in the user's time zone with counts of unarchived old records", async () => {
      const u = await createUser();
      await db.query(
        `insert into public.expenses (user_id, amount, merchant, category, source, transaction_date, created_at)
         values ($1, 5, 'Edge', 'Other', 'Test', '2026-09-30T17:00:00Z', '2026-09-30T17:00:00Z'),  -- 1 Oct 01:00 in Kuala Lumpur
                ($1, 5, 'Mid', 'Other', 'Test', '2026-09-15T04:00:00Z', '2026-09-15T04:00:00Z')`, [u]);
      const { rows } = await db.query("select * from public.backup_candidate_months($1, 'Asia/Kuala_Lumpur', '2100-01-01')", [u]);
      expect(rows.map((r) => [r.period, r.expense_count])).toEqual([["2026-09", 1], ["2026-10", 1]]);
      expect(rows.every((r) => r.unarchived_old === r.expense_count)).toBe(true); // all > 60 days old by now
    });

    it("gives each user a summary of only their own data", async () => {
      const u = await createUser();
      await addExpense(u, 90);
      await addExpense(u, 5);
      const { rows } = await as("authenticated", u, "select * from public.retention_summary()");
      expect(rows[0]).toMatchObject({ total_count: 2, old_count: 1, old_archived_count: 0, archived_months: 0 });
    });
  });

  describe("Google connection", () => {
    it("is invisible to the Data API and to other users", async () => {
      const u = await createUser();
      await db.query("select public.save_google_connection($1, 'enc-token', 'me@example.test', 'drive.file')", [u]);
      await expect(as("authenticated", u, "select * from private.google_connections")).rejects.toThrow(/permission denied/);
      await expect(as("authenticated", u, "select * from public.get_google_connection($1)", [u])).rejects.toThrow(/permission denied/);
      const status = await as("authenticated", u, "select * from public.drive_connection_status()");
      expect(status.rows[0]).toMatchObject({ is_connected: true, status: "connected", google_email: "me@example.test" });
      expect(JSON.stringify(status.rows)).not.toContain("enc-token");
      const other = await as("authenticated", A, "select * from public.drive_connection_status()");
      expect(other.rows[0].is_connected).toBe(false);
    });

    it("forgets archive trust on disconnect, so cleanup cannot rely on a Drive that is gone", async () => {
      const u = await createUser();
      const e = await addExpense(u, 90);
      await db.query("select public.save_google_connection($1, 'enc', 'me@example.test', 'drive.file')", [u]);
      await verifiedRun(u, "2026-09");
      await db.query("select public.register_verified_archive($1, '2026-09', $2::jsonb)", [u, items([e])]);
      await db.query("select public.delete_google_connection($1)", [u]);
      expect((await db.query("select status from public.backup_runs where user_id = $1", [u])).rows[0].status).toBe("failed");
      expect((await db.query("select * from public.purge_archived_expenses($1)", [u])).rows).toEqual([]);
      expect(await count(u)).toBe(1);
    });

    it("forgets archive trust when a different Google account is connected, but not when the same one reconnects", async () => {
      const u = await createUser();
      const e = await addExpense(u, 90);
      await db.query("select public.save_google_connection($1, 'enc', 'one@example.test', 'drive.file')", [u]);
      await verifiedRun(u, "2026-09");
      await db.query("select public.register_verified_archive($1, '2026-09', $2::jsonb)", [u, items([e])]);
      await db.query("select public.save_google_connection($1, 'enc2', 'one@example.test', 'drive.file')", [u]);
      expect((await db.query("select status from public.backup_runs where user_id = $1", [u])).rows[0].status).toBe("verified");
      await db.query("select public.save_google_connection($1, 'enc3', 'two@example.test', 'drive.file')", [u]);
      expect((await db.query("select status from public.backup_runs where user_id = $1", [u])).rows[0].status).toBe("failed");
    });
  });

  describe("row level security on logs", () => {
    it("shows a user only their own backup runs and cleanup log, read-only", async () => {
      await verifiedRun(A, "2026-07");
      await verifiedRun(B, "2026-07");
      await db.query("insert into public.cleanup_log (user_id, period, backup_status, status) values ($1, '2026-07', 'verified', 'deleted')", [A]);
      const runs = await as("authenticated", A, "select user_id from public.backup_runs");
      expect(runs.rows.every((r) => r.user_id === A)).toBe(true);
      const logs = await as("authenticated", B, "select * from public.cleanup_log");
      expect(logs.rows).toEqual([]);
      await expect(as("authenticated", A, "update public.backup_runs set status = 'verified'")).rejects.toThrow(/permission denied/);
      await expect(as("authenticated", A, "delete from public.cleanup_log")).rejects.toThrow(/permission denied/);
      await expect(as("authenticated", A, "insert into public.backup_runs (user_id, period) values ($1, '2026-06')", [A])).rejects.toThrow(/permission denied/);
      await expect(as("anon", null, "select * from public.backup_runs")).rejects.toThrow(/permission denied/);
    });

    it("cascades everything when the account is deleted", async () => {
      const u = await createUser();
      await db.query("select public.save_google_connection($1, 'enc', 'x@example.test', 'drive.file')", [u]);
      await verifiedRun(u, "2026-09");
      await db.query("delete from auth.users where id = $1", [u]);
      expect((await db.query("select count(*) from public.backup_runs where user_id = $1", [u])).rows[0].count).toBe("0");
      expect((await db.query("select count(*) from private.google_connections where user_id = $1", [u])).rows[0].count).toBe("0");
    });
  });
});
