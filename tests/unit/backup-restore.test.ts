import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseArchive, planRestore, toInsertRows } from "@/lib/backup/restore";
import { driveStatusLabel, nextBackupDue, periodLabel } from "@/lib/backup/status";
import { checkOAuthState, newOAuthState } from "@/lib/drive/oauth-state";
import { expense } from "../helpers/backup-fakes";
import { buildReportBundle } from "@/lib/backup/bundle";

const TZ = "Asia/Kuala_Lumpur";

function archiveText(extra: Array<Record<string, unknown>> = []) {
  const rows = [expense("u", "2026-09-10T04:00:00Z"), expense("u", "2026-09-11T05:00:00Z", { merchant: "Other Shop", amount: "7.25" })].map(({ user_id: _u, ...r }) => { void _u; return r; });
  const b = buildReportBundle({ ym: { year: 2026, month: 9 }, timezone: TZ, expenses: rows, budgets: [], previous: {}, generatedAt: "2026-12-02T00:00:00Z", preferredCurrency: "MYR" });
  const json = JSON.parse(new TextDecoder().decode(b.jsonBytes));
  json.expenses.push(...extra);
  return { text: JSON.stringify(json), rows };
}

describe("restore: parse and plan", () => {
  it("accepts a backup made by Aturan", () => {
    const { text } = archiveText();
    const r = parseArchive(text);
    expect(r).toMatchObject({ ok: true, period: "2026-09", invalid: 0 });
    expect(r.ok && r.records).toHaveLength(2);
  });

  it("rejects files that are not Aturan backups", () => {
    expect(parseArchive("not json")).toMatchObject({ ok: false });
    expect(parseArchive(JSON.stringify({ hello: "world" }))).toMatchObject({ ok: false });
    expect(parseArchive(JSON.stringify({ format: "aturan-monthly-backup", version: 99, period: "2026-09", expenses: [] }))).toMatchObject({ ok: false });
    expect(parseArchive("x".repeat(1_000_000))).toMatchObject({ ok: false });
  });

  it("skips invalid records instead of guessing, and collapses repeats inside the file", () => {
    const { text, rows } = archiveText([{ id: "not-a-uuid", amount: "5" }, { ...expense("u", "2026-09-12T04:00:00Z"), amount: "-3", user_id: undefined }, { ...archiveRows()[0], merchant: "" }]);
    const parsed = parseArchive(text);
    expect(parsed.ok && parsed.invalid).toBe(3);
    const withRepeat = JSON.parse(text);
    withRepeat.expenses.push({ ...rows[0] });
    const again = parseArchive(JSON.stringify(withRepeat));
    expect(again.ok && again.records).toHaveLength(2);
  });

  it("restores nothing that already exists: same id or same amount/merchant/time", () => {
    const { text, rows } = archiveText();
    const parsed = parseArchive(text);
    if (!parsed.ok) throw new Error("parse");
    const none = planRestore(parsed, []);
    expect(none.toInsert).toHaveLength(2);

    const byId = planRestore(parsed, [{ id: rows[0].id, amount: "999", currency: "MYR", merchant: "Different", transaction_date: "2000-01-01T00:00:00Z" }]);
    expect(byId.duplicateIds).toBe(1);
    expect(byId.toInsert).toHaveLength(1);

    const byFingerprint = planRestore(parsed, [{ id: "11111111-1111-4111-8111-111111111111", amount: 12.5, currency: "MYR", merchant: "synthetic  CAFE!", transaction_date: rows[0].transaction_date }]);
    expect(byFingerprint.duplicateMatches).toBe(1);
    expect(byFingerprint.toInsert).toHaveLength(1);

    const all = planRestore(parsed, rows.map((r) => ({ id: r.id, amount: r.amount, currency: r.currency, merchant: r.merchant, transaction_date: r.transaction_date })));
    expect(all.toInsert).toHaveLength(0); // restoring twice changes nothing
  });

  it("builds insert rows without any user id, keeping original ids", () => {
    const { text } = archiveText();
    const parsed = parseArchive(text);
    if (!parsed.ok) throw new Error("parse");
    const rows = toInsertRows(parsed.records);
    expect(rows[0]).not.toHaveProperty("user_id");
    expect(rows[0]).not.toHaveProperty("updated_at");
    expect(rows[0].id).toBe(parsed.records[0].id);
    expect(rows[1].amount).toBe("7.25");
  });
});

function archiveRows() {
  return [expense("u", "2026-09-10T04:00:00Z")].map(({ user_id: _u, ...r }) => { void _u; return r; });
}

describe("OAuth state", () => {
  const key = randomBytes(32);
  it("accepts the right user and state once", () => {
    const s = newOAuthState("user-1", 1000, key);
    expect(checkOAuthState(s.cookie, s.state, "user-1", 2000, key)).toBeTruthy();
  });
  it("rejects a wrong state, another user, an expired cookie and tampering", () => {
    const s = newOAuthState("user-1", 1000, key);
    expect(checkOAuthState(s.cookie, "other", "user-1", 2000, key)).toBeNull();
    expect(checkOAuthState(s.cookie, s.state, "user-2", 2000, key)).toBeNull();
    expect(checkOAuthState(s.cookie, s.state, "user-1", 1000 + 601_000, key)).toBeNull();
    expect(checkOAuthState(`${s.cookie}x`, s.state, "user-1", 2000, key)).toBeNull();
    expect(checkOAuthState(undefined, s.state, "user-1", 2000, key)).toBeNull();
    expect(checkOAuthState(s.cookie, null, "user-1", 2000, key)).toBeNull();
  });
});

describe("Drive status labels", () => {
  const base = { configured: true, connected: true, connectionStatus: "connected", runs: [], awaitingArchive: 0 };
  it("covers each label in the spec", () => {
    expect(driveStatusLabel({ ...base, configured: false })).toBe("Not configured");
    expect(driveStatusLabel({ ...base, connected: false })).toBe("Not connected");
    expect(driveStatusLabel(base)).toBe("Connected");
    expect(driveStatusLabel({ ...base, runs: [{ period: "2026-09", status: "verified", error: null }] })).toBe("Backup completed");
    expect(driveStatusLabel({ ...base, awaitingArchive: 4 })).toBe("Backup pending");
    expect(driveStatusLabel({ ...base, runs: [{ period: "2026-09", status: "failed", error: "x" }] })).toBe("Backup failed");
    expect(driveStatusLabel({ ...base, connectionStatus: "reconnect_required", runs: [{ period: "2026-09", status: "failed", error: "x" }] })).toBe("Reconnection required");
  });
  it("formats periods and the next due date in the user's zone", () => {
    expect(periodLabel("2026-09")).toBe("Sep 2026");
    expect(nextBackupDue(new Date("2026-12-31T20:00:00Z"), TZ).label).toBe("1 Feb 2027"); // already 1 Jan in Kuala Lumpur
  });
});
