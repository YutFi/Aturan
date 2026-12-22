/**
 * Account cards: the banks and wallets money moves through, worked out from the entries Aturan already
 * has. No balance is typed in by hand. Pure and unit-tested; nothing here adds currencies together.
 */
import { PAYMENT_METHODS, WALLETS } from "@/lib/categories";
import { brandFromName, type Brand } from "@/lib/brands";
import { addMonths, currentYearMonth, dayKeyOf, partsInZone } from "@/lib/dates";
import { toCents } from "@/lib/money";
import { entryTypeOf, inMonth, type ExpenseRow } from "@/lib/stats";

export type AccountKind = "bank" | "wallet" | "account" | "other";

export type AccountRef = { id: string; name: string; kind: AccountKind; brand: Brand | null };

export const OTHER_ACCOUNT: AccountRef = { id: "other", name: "Other payments", kind: "other", brand: null };

const GENERIC = new Set<string>(PAYMENT_METHODS.map((m) => m.toLowerCase()));

/** Which account a piece of text points at, or null when it is only a payment method such as "Card". */
export function accountFromLabel(label: string | null | undefined): AccountRef | null {
  const text = label?.trim();
  if (!text) return null;
  const brand = brandFromName(text);
  if (brand && (brand.kind === "bank" || brand.kind === "wallet")) return { id: brand.id, name: brand.name, kind: brand.kind, brand };
  const wallet = WALLETS.find((w) => w.re.test(text));
  if (wallet) return { id: `wallet:${wallet.label.toLowerCase()}`, name: wallet.label, kind: "wallet", brand: brandFromName(wallet.label) };
  if (GENERIC.has(text.toLowerCase())) return null;
  return { id: `x:${text.toLowerCase().replace(/\s+/g, " ")}`, name: text, kind: "account", brand: null };
}

/** The accounts an entry touches: spending leaves one, money received lands in one, a top-up moves between two. */
export function accountsOf(row: ExpenseRow): { from: AccountRef | null; to: AccountRef | null } {
  const type = entryTypeOf(row);
  if (type === "expense") return { from: accountFromLabel(row.from_account) ?? accountFromLabel(row.payment_method), to: null };
  if (type === "income") return { from: null, to: accountFromLabel(row.to_account) };
  return { from: accountFromLabel(row.from_account), to: accountFromLabel(row.to_account) };
}

/** True when the entry belongs to the given account id (or, for "other", to none). */
export function rowInAccount(row: ExpenseRow, id: string): boolean {
  const { from, to } = accountsOf(row);
  if (id === OTHER_ACCOUNT.id) return entryTypeOf(row) === "expense" && !from;
  return from?.id === id || to?.id === id;
}

export type AccountCard = AccountRef & {
  spentCents: number;
  receivedCents: number;
  /** Money moved into this account from another of yours (wallet top-ups). */
  toppedUpCents: number;
  /** Money moved out of this account into a wallet. */
  movedOutCents: number;
  /** Share of all spending this month, 0 to 100. */
  sharePercent: number;
  /** Against the same days last month; null when there was no spending then. */
  changePercent: number | null;
  /** Spending per day for the last 14 days, oldest first. */
  spark: number[];
  /** ISO time of the newest entry, or null. */
  lastAt: string | null;
  count: number;
};

type Acc = AccountCard & { prevSoFar: number };

const MAX_CARDS = 6;

/** Cards for this month in one currency, biggest spender first. "Other payments" collects spending with no known account. */
export function buildAccountCards(args: { entries: ExpenseRow[]; currency: string; timeZone: string; now: number }): AccountCard[] {
  const { currency, timeZone, now } = args;
  const entries = args.entries.filter((r) => r.currency === currency);
  const ym = currentYearMonth(now, timeZone);
  const today = partsInZone(now, timeZone).day;
  const days = Array.from({ length: 14 }, (_, n) => dayKeyOf(now - (13 - n) * 86_400_000, timeZone));

  const map = new Map<string, Acc>();
  const get = (ref: AccountRef): Acc => {
    let a = map.get(ref.id);
    if (!a) {
      a = { ...ref, spentCents: 0, receivedCents: 0, toppedUpCents: 0, movedOutCents: 0, sharePercent: 0, changePercent: null, spark: Array(14).fill(0), lastAt: null, count: 0, prevSoFar: 0 };
      map.set(ref.id, a);
    }
    return a;
  };
  const touch = (a: Acc, at: string) => { a.count++; if (!a.lastAt || at > a.lastAt) a.lastAt = at; };

  for (const r of inMonth(entries, ym, timeZone)) {
    const cents = toCents(r.amount);
    const { from, to } = accountsOf(r);
    const type = entryTypeOf(r);
    if (type === "expense") { const a = get(from ?? OTHER_ACCOUNT); a.spentCents += cents; touch(a, r.transaction_date); }
    else if (type === "income") { if (to) { const a = get(to); a.receivedCents += cents; touch(a, r.transaction_date); } }
    else {
      if (from) { const a = get(from); a.movedOutCents += cents; touch(a, r.transaction_date); }
      if (to) { const a = get(to); a.toppedUpCents += cents; touch(a, r.transaction_date); }
    }
  }
  // Last month, same days: spending only.
  for (const r of inMonth(entries, addMonths(ym, -1), timeZone)) {
    if (entryTypeOf(r) !== "expense" || partsInZone(r.transaction_date, timeZone).day > today) continue;
    get(accountsOf(r).from ?? OTHER_ACCOUNT).prevSoFar += toCents(r.amount);
  }
  // The sparkline crosses a month boundary, so it reads the entries directly.
  for (const r of entries) {
    if (entryTypeOf(r) !== "expense") continue;
    const i = days.indexOf(dayKeyOf(r.transaction_date, timeZone));
    if (i >= 0) get(accountsOf(r).from ?? OTHER_ACCOUNT).spark[i] += toCents(r.amount);
  }

  const all = [...map.values()].filter((a) => a.count > 0 || a.spentCents > 0);
  const totalSpent = all.reduce((s, a) => s + a.spentCents, 0);
  for (const a of all) {
    a.sharePercent = totalSpent > 0 ? Math.round((a.spentCents / totalSpent) * 100) : 0;
    a.changePercent = a.prevSoFar > 0 ? Math.round(((a.spentCents - a.prevSoFar) / a.prevSoFar) * 100) : null;
  }
  const rank = (a: Acc) => (a.id === OTHER_ACCOUNT.id ? -1 : a.spentCents + a.receivedCents + a.toppedUpCents + a.movedOutCents);
  return all
    .sort((x, y) => rank(y) - rank(x))
    .slice(0, MAX_CARDS)
    .map((a) => { const card: Partial<Acc> = { ...a }; delete card.prevSoFar; return card as AccountCard; });
}
