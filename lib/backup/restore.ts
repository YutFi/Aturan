/**
 * Restore from a monthly JSON backup: validate the file, work out which records are new, and build
 * the rows to insert. Pure functions. The rules: nothing already in Aturan is ever overwritten,
 * a record that is already present (same id, or the same amount, currency, merchant and time) is
 * skipped as a duplicate, and invalid records are reported, not guessed at.
 */
import { z } from "zod";
import { CATEGORIES, ENTRY_TYPES } from "@/lib/categories";
import { ARCHIVE_FORMAT, ARCHIVE_VERSION } from "@/lib/backup/report";
import { toCents } from "@/lib/money";

import { MAX_RESTORE_BYTES, MAX_RESTORE_RECORDS } from "@/lib/backup/limits";

export { MAX_RESTORE_BYTES, MAX_RESTORE_RECORDS };

const recordSchema = z.object({
  id: z.uuid(),
  amount: z.union([z.string(), z.number()]).refine((v) => Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) < 1e10, "bad amount"),
  currency: z.string().regex(/^[A-Z]{3}$/),
  merchant: z.string().min(1).max(200),
  category: z.enum(CATEGORIES),
  payment_method: z.string().max(50).nullable().optional(),
  // Backups made before money-in existed have none of these: they are plain spending.
  entry_type: z.enum(ENTRY_TYPES).optional().default("expense"),
  from_account: z.string().max(100).nullable().optional(),
  to_account: z.string().max(100).nullable().optional(),
  raw_text: z.string().max(2000).nullable().optional(),
  source: z.string().min(1).max(100),
  transaction_date: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "bad date"),
});

const archiveSchema = z.object({
  format: z.literal(ARCHIVE_FORMAT),
  version: z.literal(ARCHIVE_VERSION),
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  expenses: z.array(z.unknown()).max(MAX_RESTORE_RECORDS),
});

export type RestoreRecord = z.infer<typeof recordSchema>;

export type ParsedArchive =
  | { ok: true; period: string; records: RestoreRecord[]; invalid: number }
  | { ok: false; error: string };

export function parseArchive(text: string): ParsedArchive {
  if (text.length > MAX_RESTORE_BYTES) return { ok: false, error: "This file is too large to restore in one go." };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "This is not a valid JSON file." };
  }
  const head = archiveSchema.safeParse(json);
  if (!head.success) return { ok: false, error: "This is not an Aturan monthly backup (Aturan_Backup_…json)." };
  const records: RestoreRecord[] = [];
  let invalid = 0;
  const seen = new Set<string>();
  for (const item of head.data.expenses) {
    const r = recordSchema.safeParse(item);
    if (!r.success) { invalid++; continue; }
    if (seen.has(r.data.id)) continue; // repeated inside the file itself
    seen.add(r.data.id);
    records.push(r.data);
  }
  return { ok: true, period: head.data.period, records, invalid };
}

export type ExistingRow = { id: string; amount: string | number; currency: string; merchant: string; transaction_date: string; entry_type?: string };

const normalise = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const fingerprint = (r: { amount: string | number; currency: string; merchant: string; transaction_date: string; entry_type?: string }) =>
  `${r.entry_type ?? "expense"}|${toCents(r.amount)}|${r.currency}|${normalise(r.merchant)}|${new Date(r.transaction_date).getTime()}`;

export type RestorePlan = {
  total: number;
  toInsert: RestoreRecord[];
  duplicateIds: number;
  duplicateMatches: number;
  invalid: number;
};

export function planRestore(parsed: Extract<ParsedArchive, { ok: true }>, existing: ExistingRow[]): RestorePlan {
  const ids = new Set(existing.map((e) => e.id));
  const prints = new Set(existing.map(fingerprint));
  const toInsert: RestoreRecord[] = [];
  let duplicateIds = 0;
  let duplicateMatches = 0;
  for (const r of parsed.records) {
    if (ids.has(r.id)) { duplicateIds++; continue; }
    const fp = fingerprint(r);
    if (prints.has(fp)) { duplicateMatches++; continue; }
    prints.add(fp);
    toInsert.push(r);
  }
  return { total: parsed.records.length + parsed.invalid, toInsert, duplicateIds, duplicateMatches, invalid: parsed.invalid };
}

/** Rows ready for insert. user_id is filled by the database from the signed-in session. */
export function toInsertRows(records: RestoreRecord[]) {
  return records.map((r) => ({
    id: r.id,
    amount: String(Number(r.amount).toFixed(2)),
    currency: r.currency,
    merchant: r.merchant,
    category: r.category,
    payment_method: r.payment_method ?? null,
    entry_type: r.entry_type,
    from_account: r.from_account ?? null,
    to_account: r.to_account ?? null,
    raw_text: r.raw_text ?? null,
    source: r.source,
    transaction_date: new Date(r.transaction_date).toISOString(),
  }));
}
