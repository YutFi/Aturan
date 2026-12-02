/** "Generate monthly report" and restore server actions, with the database and Drive faked. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildReportBundle } from "@/lib/backup/bundle";
import { expense } from "../helpers/backup-fakes";

const state = {
  existing: [] as Array<Record<string, unknown>>,
  upserts: [] as Array<{ rows: Array<Record<string, unknown>>; opts: unknown }>,
  backups: [] as Array<{ user: string; period: string }>,
  connected: true,
  limited: false,
};

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => ({ id: "user-1", email: "a@example.test" }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc: async () => ({ data: !state.limited, error: null }) }) }));
vi.mock("@/lib/backup/supabase-store", () => ({
  createDeps: () => ({
    store: {
      loadProfile: async () => ({ timezone: "Asia/Kuala_Lumpur", currency: "MYR" }),
      hasHealthyConnection: async () => state.connected,
      listRuns: async () => [],
    },
    now: () => new Date("2026-12-02T06:00:00Z"),
  }),
}));
vi.mock("@/lib/backup/engine", () => ({
  backupMonth: async (_d: unknown, user: string, period: string) => { state.backups.push({ user, period }); return { period, status: "verified", expenseCount: 3 }; },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "order", "gte", "lt"]) chain[m] = () => chain;
    chain.range = async () => ({ data: state.existing, error: null });
    return {
      from: () => ({
        ...chain,
        upsert: (rows: Array<Record<string, unknown>>, opts: unknown) => {
          state.upserts.push({ rows, opts });
          return { select: async () => ({ data: rows.map((r) => ({ id: r.id })), error: null }) };
        },
      }),
    };
  },
}));

import { backupMonthAction, restoreAction } from "@/app/(app)/archive/actions";

function form(values: Record<string, string | File>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
}

function backupFile() {
  const rows = [expense("u", "2026-09-10T04:00:00Z"), expense("u", "2026-09-11T05:00:00Z", { merchant: "Other Shop", amount: "7.25" })].map(({ user_id: _u, ...r }) => { void _u; return r; });
  const b = buildReportBundle({ ym: { year: 2026, month: 9 }, timezone: "Asia/Kuala_Lumpur", expenses: rows, budgets: [], previous: {}, generatedAt: "2026-12-02T00:00:00Z", preferredCurrency: "MYR" });
  return { file: new File([b.jsonBytes as BlobPart], "Aturan_Backup_2026-09-01_to_2026-09-30.json", { type: "application/json" }), rows };
}

beforeEach(() => {
  state.existing = [];
  state.upserts = [];
  state.backups = [];
  state.connected = true;
  state.limited = false;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("backupMonthAction", () => {
  it("backs up the requested month for the signed-in user only", async () => {
    const r = await backupMonthAction({ status: "idle" }, form({ period: "2026-09", user_id: "someone-else" }));
    expect(r.status).toBe("ok");
    expect(state.backups).toEqual([{ user: "user-1", period: "2026-09" }]);
  });

  it("rejects invalid and future months", async () => {
    for (const period of ["", "2026-13", "September", "2027-01", "../../etc"]) {
      expect((await backupMonthAction({ status: "idle" }, form({ period }))).status).toBe("error");
    }
    expect(state.backups).toEqual([]);
  });

  it("asks to connect Drive first, and respects the rate limit", async () => {
    state.connected = false;
    expect((await backupMonthAction({ status: "idle" }, form({ period: "2026-09" }))).message).toMatch(/Connect Google Drive/);
    state.connected = true;
    state.limited = true;
    expect((await backupMonthAction({ status: "idle" }, form({ period: "2026-09" }))).message).toMatch(/Too many/);
    expect(state.backups).toEqual([]);
  });
});

describe("restoreAction", () => {
  it("previews without changing anything", async () => {
    const { file } = backupFile();
    const r = await restoreAction({ status: "idle" }, form({ source: "file", intent: "preview", file }));
    expect(r).toMatchObject({ status: "preview", preview: { period: "2026-09", total: 2, newCount: 2, duplicateCount: 0 } });
    expect(state.upserts).toEqual([]);
  });

  it("will not restore without the typed confirmation", async () => {
    const { file } = backupFile();
    const r = await restoreAction({ status: "idle" }, form({ source: "file", intent: "restore", confirm: "yes", file }));
    expect(r.status).toBe("preview");
    expect(state.upserts).toEqual([]);
  });

  it("restores only records that are not already there, never overwriting", async () => {
    const { file, rows } = backupFile();
    state.existing = [{ id: rows[0].id, amount: rows[0].amount, currency: "MYR", merchant: rows[0].merchant, transaction_date: rows[0].transaction_date }];
    const r = await restoreAction({ status: "idle" }, form({ source: "file", intent: "restore", confirm: "RESTORE", file }));
    expect(r.status).toBe("done");
    expect(r.preview).toMatchObject({ newCount: 1, duplicateCount: 1 });
    expect(state.upserts).toHaveLength(1);
    expect(state.upserts[0].opts).toEqual({ onConflict: "id", ignoreDuplicates: true });
    expect(state.upserts[0].rows.map((x) => x.id)).toEqual([rows[1].id]);
    expect(state.upserts[0].rows[0]).not.toHaveProperty("user_id");
  });

  it("restoring a month that is fully present does nothing", async () => {
    const { file, rows } = backupFile();
    state.existing = rows.map((r) => ({ id: r.id, amount: r.amount, currency: r.currency, merchant: r.merchant, transaction_date: r.transaction_date }));
    const r = await restoreAction({ status: "idle" }, form({ source: "file", intent: "restore", confirm: "RESTORE", file }));
    expect(r.message).toMatch(/Nothing to restore/);
    expect(state.upserts).toEqual([]);
  });

  it("rejects files that are not Aturan backups, and empty or missing files", async () => {
    const junk = new File(["{\"hello\":1}"], "x.json");
    expect((await restoreAction({ status: "idle" }, form({ source: "file", intent: "preview", file: junk }))).status).toBe("error");
    expect((await restoreAction({ status: "idle" }, form({ source: "file", intent: "preview" }))).status).toBe("error");
    expect(state.upserts).toEqual([]);
  });
});
