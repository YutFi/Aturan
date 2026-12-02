/**
 * Acceptance tests for monthly backup + verified retention (spec section 21), using fakes for
 * the database and Google Drive. Synthetic data only.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { backupMonth, processUser, runCleanup } from "@/lib/backup/engine";
import { FakeDrive, FakeStore, expense, makeDeps } from "../helpers/backup-fakes";

const NOW = new Date("2026-12-02T06:00:00Z");
const now = () => NOW;
const A = "user-a";
const B = "user-b";

let store: FakeStore;
let drive: FakeDrive;

function seed() {
  store.expenses = [
    expense(A, "2026-09-10T04:00:00Z"),
    expense(A, "2026-09-20T04:00:00Z", { merchant: "Synthetic Mart", amount: "40.00" }),
    expense(A, "2026-10-01T04:00:00Z"),          // older than 60 days (cutoff is 3 Oct)
    expense(A, "2026-10-20T04:00:00Z"),          // inside 60 days: must stay
    expense(A, "2026-11-15T04:00:00Z"),          // inside 60 days: must stay
    expense(A, "2026-12-01T04:00:00Z"),          // current month: never touched
    expense(B, "2026-09-11T04:00:00Z", { merchant: "User B Private Shop" }),
  ];
}
const countFor = (u: string) => store.expenses.filter((e) => e.user_id === u).length;

beforeEach(() => {
  store = new FakeStore(now);
  drive = new FakeDrive();
  store.connection.set(A, "connected");
  store.connection.set(B, "connected");
  seed();
});

describe("backupMonth", () => {
  it("uploads PDF, CSV and JSON into Aturan Archive/<year> with date-range names and verifies them", async () => {
    const r = await backupMonth(makeDeps(store, drive, now), A, "2026-09");
    expect(r).toEqual({ period: "2026-09", status: "verified", expenseCount: 2 });
    expect([...drive.folders.keys()]).toContain("Aturan Archive/2026");
    const names = [...drive.files.values()].map((f) => f.file.name).sort();
    expect(names).toEqual(["Aturan_Backup_2026-09-01_to_2026-09-30.json", "Aturan_Report_2026-09-01_to_2026-09-30.pdf", "Aturan_Transactions_2026-09-01_to_2026-09-30.csv"]);
    const run = store.runs.get(`${A}|2026-09`)!;
    expect(run.status).toBe("verified");
    expect(run.summary).toEqual({ MYR: 5250 });
    expect(run.files.pdf?.name).toBe("Aturan_Report_2026-09-01_to_2026-09-30.pdf");
  });

  it("never mixes another user's records into a backup", async () => {
    await backupMonth(makeDeps(store, drive, now), A, "2026-09");
    const all = [...drive.files.values()].map((f) => new TextDecoder().decode(f.data)).join("\n");
    expect(all).not.toContain("User B Private Shop");
  });

  it("is idempotent: running twice updates the same files and keeps one run row", async () => {
    const deps = makeDeps(store, drive, now);
    await backupMonth(deps, A, "2026-09");
    const ids = [...drive.files.keys()].sort();
    await backupMonth(deps, A, "2026-09");
    expect([...drive.files.keys()].sort()).toEqual(ids);
    expect(drive.files.size).toBe(3);
    expect([...store.runs.keys()].filter((k) => k.startsWith(`${A}|2026-09`))).toHaveLength(1);
  });

  it("returns busy instead of racing when the same month is already running", async () => {
    await store.claimRun(A, "2026-09");
    const r = await backupMonth(makeDeps(store, drive, now), A, "2026-09");
    expect(r.status).toBe("busy");
    expect(drive.uploads).toBe(0);
  });

  it("rejects a malformed month", async () => {
    const r = await backupMonth(makeDeps(store, drive, now), A, "2026-13");
    expect(r.status).toBe("failed");
  });
});

describe("retention: nothing is deleted without a verified Drive backup", () => {
  it("deletes only verified records older than 60 days, keeping recent ones", async () => {
    const res = await processUser(makeDeps(store, drive, now), A);
    expect(res.status).toBe("done");
    expect(res.backedUp.sort()).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(res.cleanup?.deleted).toBe(3); // 2 from September + 1 Oct (1 Oct)
    const left = store.expenses.filter((e) => e.user_id === A).map((e) => e.transaction_date.slice(0, 10)).sort();
    expect(left).toEqual(["2026-10-20", "2026-11-15", "2026-12-01"]);
    expect(countFor(B)).toBe(1);
    expect(store.log.filter((l) => l.status === "deleted").map((l) => [l.period, l.deleted_count])).toEqual(
      expect.arrayContaining([["2026-09", 2], ["2026-10", 1]]),
    );
  });

  it("running cleanup again deletes nothing more (safe against duplicate runs)", async () => {
    const deps = makeDeps(store, drive, now);
    await processUser(deps, A);
    const before = store.expenses.length;
    const again = await processUser(deps, A);
    expect(again.cleanup?.deleted).toBe(0);
    expect(store.expenses.length).toBe(before);
  });

  it("keeps everything when Drive is not connected", async () => {
    store.connection.set(A, "none");
    const res = await processUser(makeDeps(store, drive, now), A);
    expect(res.status).toBe("not_connected");
    expect((await runCleanup(makeDeps(store, drive, now), A)).deleted).toBe(0);
    expect(countFor(A)).toBe(6);
  });

  it("keeps everything and asks to reconnect when Google access was revoked", async () => {
    const res = await processUser(makeDeps(store, drive, now, { revoked: true }), A);
    expect(res.failed.length).toBeGreaterThan(0);
    expect(res.cleanup?.deleted).toBe(0);
    expect(countFor(A)).toBe(6);
    expect(store.connection.get(A)).toBe("reconnect_required");
    expect(store.reconnectReason).toMatch(/reconnect/i);
    // Once reconnect is required, later runs do nothing at all.
    expect((await processUser(makeDeps(store, drive, now), A)).status).toBe("not_connected");
  });

  it("keeps everything when the upload fails", async () => {
    const res = await processUser(makeDeps(store, new FakeDrive({ failUpload: true }), now), A);
    expect(res.backedUp).toEqual([]);
    expect(res.cleanup?.deleted).toBe(0);
    expect(countFor(A)).toBe(6);
    expect(store.runs.get(`${A}|2026-09`)?.status).toBe("failed");
    expect(store.log.some((l) => l.status === "skipped" && /Kept all records/.test(l.detail ?? ""))).toBe(true);
  });

  it("keeps everything and stops early when Drive storage is full", async () => {
    const full = new FakeDrive({ quotaExceeded: true });
    const res = await processUser(makeDeps(store, full, now), A);
    expect(res.failed).toHaveLength(1); // stopped after the first month
    expect(res.failed[0].reason).toMatch(/storage is full/i);
    expect(countFor(A)).toBe(6);
  });

  it("keeps everything when Drive's checksum does not match the upload", async () => {
    const res = await processUser(makeDeps(store, new FakeDrive({ wrongChecksum: true }), now), A);
    expect(res.backedUp).toEqual([]);
    expect(res.cleanup?.deleted).toBe(0);
    expect(countFor(A)).toBe(6);
  });

  it("keeps everything when the archive read back from Drive is missing a record", async () => {
    const res = await processUser(makeDeps(store, new FakeDrive({ dropRecordOnDownload: true }), now), A);
    expect(res.backedUp).toEqual([]);
    expect(res.failed[0].reason).toMatch(/differs|contain every record/);
    expect(countFor(A)).toBe(6);
  });

  it("does not delete a record that was edited after it was archived", async () => {
    const deps = makeDeps(store, drive, now);
    await backupMonth(deps, A, "2026-09");
    const edited = store.expenses.find((e) => e.user_id === A && e.transaction_date.startsWith("2026-09-10"))!;
    edited.updated_at = "2026-12-02T05:59:00.000001+00:00"; // changed after the backup
    const c = await runCleanup(deps, A);
    expect(c.deleted).toBe(1); // only the untouched September record
    expect(store.expenses.some((e) => e.id === edited.id)).toBe(true);
    // The next run re-archives it, then it can be removed.
    const next = await processUser(deps, A);
    expect(next.backedUp).toContain("2026-09");
    expect(store.expenses.some((e) => e.id === edited.id)).toBe(false);
  });

  it("does not delete anything if a month's backup later fails", async () => {
    const deps = makeDeps(store, drive, now);
    await backupMonth(deps, A, "2026-09");
    drive.opts.failUpload = true;
    await backupMonth(deps, A, "2026-09"); // re-run fails: month is no longer "verified"
    expect(store.runs.get(`${A}|2026-09`)?.status).toBe("failed");
    expect((await runCleanup(deps, A)).deleted).toBe(0);
  });

  it("reports a cleanup that errors without claiming deletion", async () => {
    await processUser(makeDeps(store, drive, now), A);
    store.purgeShouldThrow = true;
    const c = await runCleanup(makeDeps(store, drive, now), A);
    expect(c.deleted).toBe(0);
    expect(store.log.at(-1)?.status).toBe("failed");
  });

  it("never touches another user's records", async () => {
    await processUser(makeDeps(store, drive, now), A);
    expect(store.expenses.filter((e) => e.user_id === B)).toHaveLength(1);
  });

  it("keeps everything if the user deleted the backup file from Drive since it was verified", async () => {
    await backupMonth(makeDeps(store, drive, now), A, "2026-09");
    const later = () => new Date(NOW.getTime() + 3_600_000);
    const json = [...drive.files.values()].find((f) => f.file.name.endsWith(".json"))!;
    drive.files.delete(json.file.id); // user trashed it
    const c = await runCleanup(makeDeps(store, drive, later), A);
    expect(c.deleted).toBe(0);
    expect(countFor(A)).toBe(6);
    expect(store.runs.get(`${A}|2026-09`)?.status).toBe("failed");
    expect(store.log.some((l) => l.status === "skipped" && /no longer in Google Drive/.test(l.detail ?? ""))).toBe(true);
  });

  it("keeps everything if the backup file in Drive was changed since it was verified", async () => {
    await backupMonth(makeDeps(store, drive, now), A, "2026-09");
    const later = () => new Date(NOW.getTime() + 3_600_000);
    const json = [...drive.files.values()].find((f) => f.file.name.endsWith(".json"))!;
    json.file.md5Checksum = "f".repeat(32);
    expect((await runCleanup(makeDeps(store, drive, later), A)).deleted).toBe(0);
    expect(countFor(A)).toBe(6);
  });

  it("keeps everything when Drive cannot be reached at cleanup time", async () => {
    await backupMonth(makeDeps(store, drive, now), A, "2026-09");
    const later = () => new Date(NOW.getTime() + 3_600_000);
    const c = await runCleanup(makeDeps(store, drive, later, { revoked: true }), A);
    expect(c.deleted).toBe(0);
    expect(countFor(A)).toBe(6);
    expect(store.connection.get(A)).toBe("reconnect_required");
  });
});

describe("safe diagnostics", () => {
  it("names the failing step and error code without leaking messages", async () => {
    const { StepError, safeDiagnosis } = await import("@/lib/backup/diagnose");
    const text = safeDiagnosis(new StepError("claim backup", "PGRST202"));
    expect(text).toContain("claim backup");
    expect(text).toContain("PGRST202");
    expect(text).toContain("SQL");
    expect(safeDiagnosis(new Error("Supabase admin access is not configured on the server."))).toContain("SUPABASE_SECRET_KEY");
    expect(safeDiagnosis(new Error("secret token abc123"))).not.toContain("abc123");
  });
});
