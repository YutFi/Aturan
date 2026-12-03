/**
 * API tests for the Android companion endpoints (/api/android/*). Supabase is replaced by an
 * in-memory fake; database behaviour (idempotency keys, device checks) is covered by
 * tests/db/android.test.ts. All messages are synthetic.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => undefined,
}));

type Row = Record<string, unknown>;
type Fake = {
  users: Map<string, { id: string; email: string; password: string }>;
  tokens: Map<string, string>; // access token -> user id
  refresh: Map<string, string>; // refresh token -> user id
  devices: Row[];
  expenses: Row[];
  keys: Map<string, { status: string; id: string }>;
  limits: Map<string, number>;
  ingestCalls: Row[];
  signedOut: string[];
};
const fake = {} as Fake;
let tokenSeq = 0;

function newSession(userId: string) {
  tokenSeq += 1;
  const access = `access.${"x".repeat(24)}.${tokenSeq}`;
  const refresh = `refresh-${tokenSeq}-abcdefgh`;
  fake.tokens.set(access, userId);
  fake.refresh.set(refresh, userId);
  return { access_token: access, refresh_token: refresh, expires_at: 1_900_000_000 };
}

function table(name: string) {
  const rows = () => (name === "android_devices" ? fake.devices : name === "expenses" ? fake.expenses : name === "profiles" ? [{ id: "*", timezone: "Asia/Kuala_Lumpur" }] : []);
  const filters: Array<(r: Row) => boolean> = [];
  let patch: Row | null = null;
  const builder = {
    select: () => builder,
    update: (p: Row) => { patch = p; return builder; },
    eq: (col: string, v: unknown) => { if (!(name === "profiles")) filters.push((r) => r[col] === v); return builder; },
    in: (col: string, vs: unknown[]) => { filters.push((r) => vs.includes(r[col])); return builder; },
    maybeSingle: async () => ({ data: rows().find((r) => filters.every((f) => f(r))) ?? null, error: null }),
    then: (resolve: (v: unknown) => void) => {
      const hit = rows().filter((r) => filters.every((f) => f(r)));
      if (patch) hit.forEach((r) => Object.assign(r, patch));
      resolve({ data: hit, error: null });
    },
  };
  return builder;
}

const admin = {
  rpc: async (fn: string, a: Row) => {
    if (fn === "rate_limit_hit") {
      const hits = (fake.limits.get(String(a.p_key)) ?? 0) + 1;
      fake.limits.set(String(a.p_key), hits);
      return { data: hits <= Number(a.p_limit), error: null };
    }
    if (fn === "android_register_device") {
      let d = fake.devices.find((x) => x.user_id === a.p_user_id && x.install_id === a.p_install_id);
      if (!d) { d = { id: `0000000${fake.devices.length + 1}-0000-4000-8000-000000000000`, user_id: a.p_user_id, install_id: a.p_install_id }; fake.devices.push(d); }
      d.revoked_at = null;
      return { data: d.id, error: null };
    }
    if (fn === "android_ingest") {
      fake.ingestCalls.push(a);
      const dev = fake.devices.find((d) => d.id === a.p_device_id && d.user_id === a.p_user_id && !d.revoked_at);
      if (!dev) return { data: null, error: { code: "42501", message: "device is not connected" } };
      const k = `${a.p_user_id}|${a.p_idempotency_key}`;
      const prev = fake.keys.get(k);
      if (prev) return { data: [{ result_status: `replayed_${prev.status}`, expense_id: prev.id }], error: null };
      const dup = fake.expenses.find((e) => e.user_id === a.p_user_id && e.amount === a.p_amount && e.merchant === a.p_merchant);
      const id = dup ? String(dup.id) : `e${fake.expenses.length + 1}`;
      if (!dup) fake.expenses.push({ id, user_id: a.p_user_id, amount: a.p_amount, merchant: a.p_merchant, raw_text: a.p_raw_text, source: a.p_source, entry_type: a.p_entry_type });
      fake.keys.set(k, { status: dup ? "duplicate" : "created", id });
      return { data: [{ result_status: dup ? "duplicate" : "created", expense_id: id }], error: null };
    }
    throw new Error(`unexpected rpc ${fn}`);
  },
  from: table,
  auth: {
    getUser: async (token: string) => {
      const id = fake.tokens.get(token);
      if (!id) return { data: { user: null }, error: { status: 401 } };
      const u = [...fake.users.values()].find((x) => x.id === id)!;
      return { data: { user: { id, email: u.email, user_metadata: { display_name: "Tester" } } }, error: null };
    },
    admin: { signOut: async (jwt: string) => { fake.signedOut.push(jwt); fake.tokens.delete(jwt); return { error: null }; } },
  },
};

const authClient = {
  auth: {
    signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
      const u = fake.users.get(email);
      if (!u || u.password !== password) return { data: { session: null, user: null }, error: { status: 400, code: "invalid_credentials" } };
      return { data: { session: newSession(u.id), user: { id: u.id, email, user_metadata: { display_name: "Tester" } } }, error: null };
    },
    refreshSession: async ({ refresh_token }: { refresh_token: string }) => {
      const id = fake.refresh.get(refresh_token);
      if (!id) return { data: { session: null, user: null }, error: { status: 400 } };
      fake.refresh.delete(refresh_token);
      return { data: { session: newSession(id), user: { id } }, error: null };
    },
  },
};

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => admin }));
vi.mock("@/lib/android/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/android/auth")>()), createAuthClient: () => authClient }));

import { POST as login } from "@/app/api/android/auth/login/route";
import { POST as refresh } from "@/app/api/android/auth/refresh/route";
import { GET as status, POST as heartbeat } from "@/app/api/android/device/route";
import { POST as disconnect } from "@/app/api/android/device/disconnect/route";
import { POST as upload } from "@/app/api/android/transactions/route";
import { POST as verify } from "@/app/api/android/transactions/verify/route";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const INSTALL = "install-aaaa-bbbb-cccc";

function req(body: unknown, headers: Record<string, string> = {}) {
  return new Request("https://aturan.test/api/android", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9", ...headers },
    body: JSON.stringify(body),
  });
}

async function signIn(email = "a@example.test", install = INSTALL) {
  const res = await login(req({ email, password: "correct horse", device: { install_id: install, device_name: "Test Phone", os_version: "15", app_version: "1.0.0" } }));
  return { res, json: await res.json() };
}

function authed(session: { access_token: string; device_id: string }) {
  return { authorization: `Bearer ${session.access_token}`, "x-aturan-device": session.device_id };
}

const now = new Date().toISOString();
const item = (over: Record<string, unknown> = {}) => ({
  idempotency_key: "key-0000000000000001",
  raw_text: "RM25.90 spent at Synthetic Cafe using card ending 1234",
  app_package: "com.example.bank",
  app_name: "Example Bank",
  posted_at: now,
  ...over,
});

beforeEach(() => {
  Object.assign(fake, {
    users: new Map([
      ["a@example.test", { id: USER, email: "a@example.test", password: "correct horse" }],
      ["b@example.test", { id: OTHER, email: "b@example.test", password: "correct horse" }],
    ]),
    tokens: new Map(), refresh: new Map(), devices: [], expenses: [], keys: new Map(), limits: new Map(), ingestCalls: [], signedOut: [],
  });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("android sign-in", () => {
  it("signs in with the existing account and registers the phone", async () => {
    const { res, json } = await signIn();
    expect(res.status).toBe(200);
    expect(json).toMatchObject({ status: "success", account: { email: "a@example.test", display_name: "Tester" } });
    expect(json.access_token).toBeTruthy();
    expect(json.refresh_token).toBeTruthy();
    expect(fake.devices).toHaveLength(1);
    expect(fake.devices[0].user_id).toBe(USER);
  });

  it("rejects a wrong password without saying which part was wrong", async () => {
    const res = await login(req({ email: "a@example.test", password: "nope", device: { install_id: INSTALL } }));
    expect(res.status).toBe(401);
    expect((await res.json()).status).toBe("invalid_credentials");
    expect(fake.devices).toHaveLength(0);
  });

  it("validates the body", async () => {
    for (const body of [{}, { email: "a@example.test", password: "x" }, { email: "bad", password: "x", device: { install_id: INSTALL } }, { email: "a@example.test", password: "x", device: { install_id: "short" } }]) {
      expect((await login(req(body))).status, JSON.stringify(body)).toBe(400);
    }
  });

  it("rate limits repeated attempts for one email", async () => {
    let last = 0;
    for (let i = 0; i < 9; i++) {
      last = (await login(req({ email: "a@example.test", password: "nope", device: { install_id: INSTALL } }))).status;
    }
    expect(last).toBe(429);
  });

  it("refreshes a session and refuses a disconnected phone", async () => {
    const { json } = await signIn();
    const r1 = await refresh(req({ refresh_token: json.refresh_token, device_id: json.device_id }));
    const j1 = await r1.json();
    expect(r1.status).toBe(200);
    expect(j1.refresh_token).not.toBe(json.refresh_token);

    fake.devices[0].revoked_at = new Date().toISOString();
    const r2 = await refresh(req({ refresh_token: j1.refresh_token, device_id: json.device_id }));
    expect(r2.status).toBe(401);
    expect((await r2.json()).status).toBe("device_disconnected");
    expect(fake.signedOut).toHaveLength(1);
  });
});

describe("android device status", () => {
  it("needs a valid token and the phone's id", async () => {
    const { json } = await signIn();
    const noToken = await status(new Request("https://aturan.test/api/android/device", { headers: { "x-aturan-device": json.device_id } }));
    expect(noToken.status).toBe(401);
    const badToken = await status(new Request("https://aturan.test/api/android/device", { headers: { authorization: "Bearer not.a.real.token.at.all.zzzz", "x-aturan-device": json.device_id } }));
    expect(badToken.status).toBe(401);
  });

  it("will not accept another person's phone id", async () => {
    const a = (await signIn()).json;
    const b = (await signIn("b@example.test", "install-other-phone-1")).json;
    const res = await status(new Request("https://aturan.test/api/android/device", { headers: { authorization: `Bearer ${a.access_token}`, "x-aturan-device": b.device_id } }));
    expect(res.status).toBe(401);
  });

  it("records the heartbeat so the web wizard can verify the connection", async () => {
    const { json } = await signIn();
    const res = await heartbeat(req({ notification_access: true, listener_connected: true, monitoring_enabled: true, pending_count: 2, app_version: "1.0.0" }, authed(json)));
    expect(res.status).toBe(200);
    expect(fake.devices[0]).toMatchObject({ notification_access: true, listener_connected: true, monitoring_enabled: true, pending_count: 2 });
    expect((await res.json()).account.email).toBe("a@example.test");
  });

  it("disconnects the phone and signs its session out", async () => {
    const { json } = await signIn();
    const res = await disconnect(req({}, authed(json)));
    expect(res.status).toBe(200);
    expect(fake.devices[0].revoked_at).toBeTruthy();
    expect(fake.signedOut).toContain(json.access_token);
    const after = await upload(req({ items: [item()] }, authed(json)));
    expect(after.status).toBe(401);
  });
});

describe("android transaction upload", () => {
  it("saves a payment to the signed-in person's account", async () => {
    const { json } = await signIn();
    const res = await upload(req({ items: [item()] }, authed(json)));
    const out = await res.json();
    expect(res.status).toBe(200);
    expect(out.results[0]).toMatchObject({ status: "created", replayed: false });
    expect(fake.expenses[0]).toMatchObject({ user_id: USER, amount: "25.90", merchant: "Synthetic Cafe", source: "Android · Example Bank" });
  });

  it("a retried upload with the same key is not saved twice", async () => {
    const { json } = await signIn();
    await upload(req({ items: [item()] }, authed(json)));
    const res = await upload(req({ items: [item()] }, authed(json)));
    expect((await res.json()).results[0]).toMatchObject({ status: "created", replayed: true });
    expect(fake.expenses).toHaveLength(1);
  });

  it("never saves one-time codes, even if the phone sent one", async () => {
    const { json } = await signIn();
    const texts = [
      "Your Maybank TAC is 483920. Do not share it with anyone.",
      "OTP 123456 for RM25.00 transaction at Synthetic Shop. Valid for 3 minutes.",
      "Your verification code is 8812",
    ];
    const res = await upload(req({ items: texts.map((raw_text, i) => item({ raw_text, idempotency_key: `otp-key-000000000${i}` })) }, authed(json)));
    const out = await res.json();
    expect(out.results.map((r: { status: string }) => r.status)).toEqual(["rejected_sensitive", "rejected_sensitive", "rejected_sensitive"]);
    expect(fake.ingestCalls).toHaveLength(0);
  });

  it("sends unclear payments to the review list instead of guessing", async () => {
    const { json } = await signIn();
    const res = await upload(req({ items: [item({ raw_text: "Payment successful to SYNTHETIC STORE" })] }, authed(json)));
    const r = (await res.json()).results[0];
    expect(r.status).toBe("needs_review");
    expect(r.suggestion).toBeTruthy();
    expect(fake.expenses).toHaveLength(0);
  });

  it("saves a reviewed payment with the person's corrections", async () => {
    const { json } = await signIn();
    const res = await upload(req({ items: [item({ raw_text: "Payment successful to SYNTHETIC STORE", correction: { amount: "12.30", currency: "MYR", merchant: "Synthetic Store", entry_type: "expense" } })] }, authed(json)));
    expect((await res.json()).results[0].status).toBe("created");
    expect(fake.expenses[0]).toMatchObject({ amount: "12.30", merchant: "Synthetic Store" });
  });

  it("ignores promotional messages", async () => {
    const { json } = await signIn();
    const res = await upload(req({ items: [item({ raw_text: "Get 20% cashback promo on RM50 spend this weekend! T&C apply." })] }, authed(json)));
    expect((await res.json()).results[0].status).toBe("ignored");
    expect(fake.expenses).toHaveLength(0);
  });

  it("rejects bad batches", async () => {
    const { json } = await signIn();
    const many = Array.from({ length: 26 }, (_, i) => item({ idempotency_key: `batch-key-0000000${String(i).padStart(2, "0")}` }));
    for (const body of [{}, { items: [] }, { items: many }, { items: [item(), item()] }, { items: [item({ idempotency_key: "bad key!" })] }, { items: [item({ app_package: "not a package" })] }]) {
      expect((await upload(req(body, authed(json)))).status, JSON.stringify(body).slice(0, 60)).toBe(400);
    }
  });

  it("refuses notification times far from now", async () => {
    const { json } = await signIn();
    const res = await upload(req({ items: [item({ posted_at: "2020-01-01T00:00:00Z" })] }, authed(json)));
    expect((await res.json()).results[0].status).toBe("invalid");
  });

  it("never echoes notification text or tokens back", async () => {
    const { json } = await signIn();
    const text = await (await upload(req({ items: [item()] }, authed(json)))).text();
    expect(text).not.toContain("card ending 1234");
    expect(text).not.toContain(json.access_token);
  });

  it("verify returns only the caller's own expense ids", async () => {
    const { json } = await signIn();
    await upload(req({ items: [item()] }, authed(json)));
    fake.expenses.push({ id: "33333333-3333-4333-8333-333333333333", user_id: OTHER });
    fake.expenses[0].id = "44444444-4444-4444-8444-444444444444";
    const res = await verify(req({ expense_ids: ["33333333-3333-4333-8333-333333333333", "44444444-4444-4444-8444-444444444444"] }, authed(json)));
    expect((await res.json()).existing).toEqual(["44444444-4444-4444-8444-444444444444"]);
  });
});
