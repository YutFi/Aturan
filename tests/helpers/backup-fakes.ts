/** In-memory stand-ins for the database and Google Drive, with failure switches. Synthetic data only. */
import { createHash } from "node:crypto";
import { DriveError, type DriveApi, type DriveFile } from "@/lib/drive/client";
import { GrantRevokedError } from "@/lib/drive/google";
import { monthKeyOf, monthRangeIso } from "@/lib/dates";
import type { ArchiveExpense } from "@/lib/backup/report";
import type { BackupStore, Candidate, CleanupEntry, Deps, RunRow } from "@/lib/backup/engine";
import type { BudgetRow } from "@/lib/stats";

const md5 = (b: Uint8Array) => createHash("md5").update(b).digest("hex");

export type FakeDriveOptions = {
  failUpload?: boolean;
  quotaExceeded?: boolean;
  /** Drive reports a checksum that does not match what was uploaded. */
  wrongChecksum?: boolean;
  /** Downloading the JSON returns a copy with the last record missing. */
  dropRecordOnDownload?: boolean;
};

export class FakeDrive implements DriveApi {
  folders = new Map<string, string>(); // "a/b/c" -> id
  files = new Map<string, { file: DriveFile; data: Uint8Array; folderId: string; mimeType: string }>();
  uploads = 0;
  constructor(public opts: FakeDriveOptions = {}) {}

  async ensureFolderPath(path: string[]) {
    let id = "root";
    const acc: string[] = [];
    for (const p of path) {
      acc.push(p);
      const key = acc.join("/");
      if (!this.folders.has(key)) this.folders.set(key, `folder-${this.folders.size + 1}`);
      id = this.folders.get(key)!;
    }
    return id;
  }

  async upsertFile({ folderId, name, mimeType, data }: { folderId: string; name: string; mimeType: string; data: Uint8Array }) {
    if (this.opts.quotaExceeded) throw new DriveError("Google Drive returned 403 (storageQuotaExceeded).", 403, "storageQuotaExceeded");
    if (this.opts.failUpload) throw new DriveError("Google Drive returned 500.", 500);
    this.uploads++;
    const existing = [...this.files.values()].find((f) => f.folderId === folderId && f.file.name === name);
    const id = existing?.file.id ?? `file-${this.files.size + 1}`;
    const file: DriveFile = { id, name, md5Checksum: this.opts.wrongChecksum ? "0".repeat(32) : md5(data), size: String(data.length), webViewLink: `https://drive.example.test/${id}` };
    this.files.set(id, { file, data, folderId, mimeType });
    return file;
  }

  async getFile(id: string) {
    return this.files.get(id)?.file ?? null;
  }

  async download(id: string) {
    const entry = this.files.get(id);
    if (!entry) throw new DriveError("Not found", 404);
    if (this.opts.dropRecordOnDownload && entry.mimeType === "application/json") {
      const j = JSON.parse(new TextDecoder().decode(entry.data));
      j.expenses.pop();
      return new TextEncoder().encode(JSON.stringify(j, null, 2));
    }
    return entry.data;
  }
}

type Archived = { updated_at: string; period: string };

export class FakeStore implements BackupStore {
  expenses: Array<ArchiveExpense & { user_id: string }> = [];
  budgets: Array<BudgetRow & { user_id: string }> = [];
  runs = new Map<string, RunRow>(); // `${user}|${period}`
  archived = new Map<string, Archived>(); // `${user}|${expenseId}`
  log: Array<CleanupEntry & { user_id: string }> = [];
  connection = new Map<string, "connected" | "reconnect_required" | "none">();
  reconnectReason: string | null = null;
  purgeShouldThrow = false;

  constructor(private now: () => Date, private timezone = "Asia/Kuala_Lumpur") {}

  async hasHealthyConnection(u: string) { return this.connection.get(u) === "connected"; }
  async setReconnectRequired(u: string, reason: string) { this.connection.set(u, "reconnect_required"); this.reconnectReason = reason; }
  async loadProfile() { return { timezone: this.timezone, currency: "MYR" }; }
  async loadExpenses(u: string, from: string, to: string) {
    return this.expenses.filter((e) => e.user_id === u && e.transaction_date >= from && e.transaction_date < to).map(({ user_id: _u, ...e }) => { void _u; return e; });
  }
  async loadBudgets(u: string) { return this.budgets.filter((b) => b.user_id === u); }
  async claimRun(u: string, period: string) {
    const key = `${u}|${period}`;
    const r = this.runs.get(key);
    if (r && r.status === "running" && new Date(r.started_at).getTime() > this.now().getTime() - 600_000) return false;
    this.runs.set(key, { period, status: "running", expense_count: r?.expense_count ?? 0, files: r?.files ?? {}, summary: r?.summary ?? {}, error: null, attempts: (r?.attempts ?? 0) + 1, started_at: this.now().toISOString(), finished_at: null, verified_at: r?.verified_at ?? null });
    return true;
  }
  async finishRun(u: string, period: string, patch: Partial<RunRow>) {
    const key = `${u}|${period}`;
    this.runs.set(key, { ...this.runs.get(key)!, ...patch });
  }
  async listRuns(u: string) { return [...this.runs].filter(([k]) => k.startsWith(`${u}|`)).map(([, v]) => v); }
  async registerArchive(u: string, period: string, items: Array<{ id: string; updated_at: string }>) {
    if (this.runs.get(`${u}|${period}`)?.status !== "verified") throw new Error("not verified");
    let n = 0;
    for (const i of items) {
      const e = this.expenses.find((x) => x.id === i.id && x.user_id === u && x.updated_at === i.updated_at);
      if (e) { this.archived.set(`${u}|${i.id}`, { updated_at: i.updated_at, period }); n++; }
    }
    return n;
  }
  async candidateMonths(u: string, tz: string, beforeIso: string): Promise<Candidate[]> {
    const cutoff = new Date(this.now().getTime() - 60 * 86_400_000).toISOString();
    const by = new Map<string, Candidate>();
    for (const e of this.expenses.filter((x) => x.user_id === u && x.transaction_date < beforeIso)) {
      const p = monthKeyOf(e.transaction_date, tz);
      const c = by.get(p) ?? { period: p, expense_count: 0, unarchived_old: 0 };
      c.expense_count++;
      const a = this.archived.get(`${u}|${e.id}`);
      if (e.transaction_date < cutoff && e.created_at < cutoff && !(a && a.updated_at === e.updated_at)) c.unarchived_old++;
      by.set(p, c);
    }
    return [...by.values()].sort((a, b) => a.period.localeCompare(b.period));
  }
  /** Mirrors public.purge_archived_expenses(): deletes only verified, unchanged, older-than-60-days rows. */
  async purge(u: string, dryRun: boolean) {
    if (this.purgeShouldThrow) throw new Error("boom");
    const cutoff = new Date(this.now().getTime() - 60 * 86_400_000).toISOString();
    const out = new Map<string, number>();
    const keep: typeof this.expenses = [];
    for (const e of this.expenses) {
      const a = this.archived.get(`${u}|${e.id}`);
      const ok = e.user_id === u && a && a.updated_at === e.updated_at && e.transaction_date < cutoff && e.created_at < cutoff && this.runs.get(`${u}|${a.period}`)?.status === "verified";
      if (ok && a) out.set(a.period, (out.get(a.period) ?? 0) + 1);
      if (!ok || dryRun) keep.push(e);
    }
    this.expenses = keep;
    return [...out].map(([period, affected]) => ({ period, affected }));
  }
  async logCleanup(u: string, entry: CleanupEntry) { this.log.push({ user_id: u, ...entry }); }
}

export function makeDeps(store: FakeStore, drive: FakeDrive, now: () => Date, opts: { revoked?: boolean } = {}): Deps {
  return {
    store,
    now,
    async openDrive() {
      if (opts.revoked) throw new GrantRevokedError();
      return drive;
    },
  };
}

let seq = 0;
export function expense(user: string, iso: string, o: Partial<ArchiveExpense> = {}): ArchiveExpense & { user_id: string } {
  seq++;
  return {
    user_id: user,
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`,
    amount: "12.50",
    currency: "MYR",
    merchant: "Synthetic Cafe",
    category: "Food & Drink",
    payment_method: "Card",
    raw_text: null,
    source: "Test",
    transaction_date: iso,
    created_at: iso,
    updated_at: `${iso.slice(0, 19)}.123456+00:00`,
    ...o,
  };
}

export { monthRangeIso };
