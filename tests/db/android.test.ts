/**
 * Database tests for Android AutoTrack: phone registration, replay-safe saving and isolation.
 * Synthetic data only. Run with `npm run test:db`.
 */
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const run = url ? describe : describe.skip;

let db: Client;

async function newUser(): Promise<string> {
  const id = randomUUID();
  await db.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@example.test`]);
  return id;
}

async function as<T extends Record<string, unknown>>(role: string, userId: string | null, sql: string, params: unknown[] = []) {
  await db.query("begin");
  try {
    await db.query(`set local role ${role}`);
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(userId ? { sub: userId, role } : { role })]);
    return await db.query<T>(sql, params);
  } finally {
    await db.query("rollback");
  }
}

async function register(user: string, install: string): Promise<string> {
  const { rows } = await db.query("select public.android_register_device($1, $2, 'Test Phone', '15', '1.0.0') as id", [user, install]);
  return rows[0].id as string;
}

async function ingest(user: string, device: string, key: string, o: { amount?: string; merchant?: string } = {}) {
  const { rows } = await db.query(
    `select * from public.android_ingest($1, $2, $3, $4, 'MYR', $5, 'Food & Drink', 'Card', 'synthetic text', 'Android · Test Bank', now(), 'expense', null, null)`,
    [user, device, key, o.amount ?? "12.50", o.merchant ?? "Synthetic Cafe"],
  );
  return rows[0] as { result_status: string; expense_id: string };
}

run("android companion database", () => {
  beforeAll(async () => {
    db = new Client({ connectionString: url });
    await db.connect();
  });
  afterAll(async () => {
    await db?.end();
  });

  it("registers a phone once per install and reconnects it after a disconnect", async () => {
    const user = await newUser();
    const a = await register(user, "install-aaaaaaaaaaaa");
    await db.query("update public.android_devices set revoked_at = now() where id = $1", [a]);
    const again = await register(user, "install-aaaaaaaaaaaa");
    expect(again).toBe(a);
    const { rows } = await db.query("select revoked_at from public.android_devices where id = $1", [a]);
    expect(rows[0].revoked_at).toBeNull();
  });

  it("keeps at most five connected phones per person", async () => {
    const user = await newUser();
    for (let i = 0; i < 7; i++) await register(user, `install-many-phones-${i}`);
    const { rows } = await db.query("select count(*)::int as n from public.android_devices where user_id = $1 and revoked_at is null", [user]);
    expect(rows[0].n).toBe(5);
  });

  it("saves once per idempotency key and reports replays", async () => {
    const user = await newUser();
    const device = await register(user, "install-idempotency-1");
    const first = await ingest(user, device, "key-idempotent-00001");
    expect(first.result_status).toBe("created");
    const replay = await ingest(user, device, "key-idempotent-00001");
    expect(replay).toEqual({ result_status: "replayed_created", expense_id: first.expense_id });
    // A different key for the same payment is still caught by the duplicate window.
    const dup = await ingest(user, device, "key-idempotent-00002");
    expect(dup.result_status).toBe("duplicate");
    const { rows } = await db.query("select count(*)::int as n from public.expenses where user_id = $1", [user]);
    expect(rows[0].n).toBe(1);
    const dev = await db.query("select synced_count, last_sync_at from public.android_devices where id = $1", [device]);
    expect(dev.rows[0].synced_count).toBe(1);
    expect(dev.rows[0].last_sync_at).not.toBeNull();
  });

  it("refuses uploads from a disconnected phone or someone else's phone", async () => {
    const user = await newUser();
    const other = await newUser();
    const device = await register(user, "install-revoked-0001");
    const otherDevice = await register(other, "install-revoked-0002");
    await expect(ingest(user, otherDevice, "key-cross-user-00001")).rejects.toThrow(/device is not connected/);
    await db.query("update public.android_devices set revoked_at = now() where id = $1", [device]);
    await expect(ingest(user, device, "key-revoked-0000001")).rejects.toThrow(/device is not connected/);
  });

  it("keeps idempotency keys separate per person", async () => {
    const a = await newUser();
    const b = await newUser();
    const da = await register(a, "install-key-scope-a1");
    const dbv = await register(b, "install-key-scope-b1");
    expect((await ingest(a, da, "key-shared-value-001")).result_status).toBe("created");
    expect((await ingest(b, dbv, "key-shared-value-001")).result_status).toBe("created");
  });

  it("lets people see only their own phones and not change them from the browser", async () => {
    const a = await newUser();
    const b = await newUser();
    await register(a, "install-rls-a-000001");
    const bDevice = await register(b, "install-rls-b-000001");
    const mine = await as("authenticated", a, "select user_id from public.android_devices");
    expect(mine.rows.every((r) => r.user_id === a)).toBe(true);
    expect(mine.rows).toHaveLength(1);
    await expect(as("authenticated", a, "update public.android_devices set listener_connected = true where id = $1", [bDevice]))
      .rejects.toThrow(/permission denied/);
    await expect(as("anon", null, "select * from public.android_devices")).rejects.toThrow(/permission denied/);
  });

  it("only the server can register phones or save through android_ingest", async () => {
    const a = await newUser();
    await expect(as("authenticated", a, "select public.android_register_device($1, 'install-sneaky-00001', null, null, null)", [a]))
      .rejects.toThrow(/permission denied/);
    await expect(as("authenticated", a, `select * from public.android_ingest($1, gen_random_uuid(), 'key-sneaky-00000001', 1, 'MYR', 'x', 'Other', null, 'x', 'x', now())`, [a]))
      .rejects.toThrow(/permission denied/);
  });

  it("shows the web wizard the latest connected phone", async () => {
    const a = await newUser();
    const device = await register(a, "install-status-00001");
    await db.query("update public.android_devices set notification_access = true, listener_connected = true, monitoring_enabled = true where id = $1", [device]);
    const { rows } = await as("authenticated", a, "select * from public.android_connection_status()");
    expect(rows[0]).toMatchObject({ device_id: device, notification_access: true, listener_connected: true });
    const none = await as("authenticated", await newUser(), "select * from public.android_connection_status()");
    expect(none.rows).toHaveLength(0);
  });
});

run("android wizard verification", () => {
  beforeAll(async () => {
    db = new Client({ connectionString: url });
    await db.connect();
  });
  afterAll(async () => {
    await db?.end();
  });

  async function verifyAs(user: string) {
    await db.query("begin");
    try {
      await db.query("set local role authenticated");
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user, role: "authenticated" })]);
      const { rows } = await db.query("select public.autotrack_verify_android() as ok");
      await db.query("commit");
      return rows[0].ok as boolean;
    } catch (e) {
      await db.query("rollback");
      throw e;
    }
  }

  it("marks the setup connected only when the phone reports everything working recently", async () => {
    const user = await newUser();
    expect(await verifyAs(user)).toBe(false); // no phone yet
    const device = await register(user, "install-verify-000001");
    expect(await verifyAs(user)).toBe(false); // signed in but no access yet
    await db.query("update public.android_devices set notification_access = true, listener_connected = true, monitoring_enabled = true, last_seen_at = now() where id = $1", [device]);
    expect(await verifyAs(user)).toBe(true);
    const { rows } = await db.query("select platform, verified_at, verify_failed from public.autotrack_setups where user_id = $1", [user]);
    expect(rows[0].platform).toBe("android");
    expect(rows[0].verified_at).not.toBeNull();
  });

  it("does not count a stale or disconnected phone", async () => {
    const user = await newUser();
    const device = await register(user, "install-verify-000002");
    await db.query("update public.android_devices set notification_access = true, listener_connected = true, monitoring_enabled = true, last_seen_at = now() - interval '1 hour' where id = $1", [device]);
    expect(await verifyAs(user)).toBe(false);
    await db.query("update public.android_devices set last_seen_at = now(), revoked_at = now() where id = $1", [device]);
    expect(await verifyAs(user)).toBe(false);
  });

  it("cannot be called without signing in", async () => {
    await db.query("begin");
    try {
      await db.query("set local role anon");
      await expect(db.query("select public.autotrack_verify_android()")).rejects.toThrow(/permission denied/);
    } finally {
      await db.query("rollback");
    }
  });
});
