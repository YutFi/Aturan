/**
 * The learning categoriser.
 *
 * Aturan starts with built-in word lists (lib/parser.ts). Whenever a person changes a category,
 * the choice is remembered, and the next transaction from that shop gets the same category.
 * Nothing leaves the app: no AI service, no model, just small rules stored per person.
 *
 * Two kinds of rule, keyed on what the transaction says:
 * - merchant: the whole shop name, cleaned ("demo noodle house"; "GRAB*A-123" and "Grab Malaysia" are both "grab"). One correction is enough. The latest choice wins.
 * - keyword: one word of a shop name ("noodle"). The first word of a name is its brand and counts double,
 *   so one correction teaches "McDonald's KLCC" -> "McDonald's Bangsar". Any other word needs two
 *   corrections in the same direction before it is used, so a one-off like "Bangsar" never sticks.
 *
 * All of this is pure and has no database or network access, so it is easy to test.
 */
import { CATEGORIES, UNKNOWN_MERCHANT, type Category } from "@/lib/categories";
import { shopKeyOf } from "@/lib/shop-name";

export type RuleKind = "merchant" | "keyword";

export type CategoryRule = {
  kind: RuleKind;
  /** Lower-case merchant name, or one lower-case word. */
  key: string;
  category: Category;
  /** How strongly the person has confirmed this. */
  hits: number;
};

export type Suggestion = { category: Category; source: RuleKind; key: string };

/** A keyword rule is only used once its score reaches this. */
export const KEYWORD_MIN_HITS = 2;
/** A score never grows past this, so an old habit can still be changed by a few new corrections. */
export const MAX_HITS = 10;
/** The first word of a name is the brand. It counts this much per correction. */
export const BRAND_WEIGHT = 2;

/** Words that say nothing about what a shop sells. */
const STOP_WORDS = new Set([
  "sdn", "bhd", "berhad", "plt", "ltd", "inc", "enterprise", "enterprises", "trading", "resources", "holdings", "group",
  "the", "and", "for", "pay", "payment", "payments", "online", "malaysia", "msia", "com", "www", "kl", "pj", "jb", "app",
  "debit", "credit", "card", "transfer", "purchase", "pos", "ref", "txn",
]);

/**
 * "Demo Noodle House*" and "DEMO NOODLE HOUSE" are the same shop, and so are "GRAB*A-123" and
 * "Grab Malaysia": the key is built from the cleaned shop name (lib/shop-name.ts).
 */
export function merchantKeyOf(merchant: string): string {
  return shopKeyOf(merchant);
}

/** How rules saved before shop names were cleaned were keyed: the raw text, lower-cased. Only used to find old rules. */
function legacyKeyOf(merchant: string): string {
  return merchant.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 120);
}

/** True when there is a real shop name to learn from. */
export function isLearnable(merchant: string): boolean {
  const key = merchantKeyOf(merchant);
  return key.length >= 2 && key !== merchantKeyOf(UNKNOWN_MERCHANT);
}

/** The words of a shop name worth remembering, brand word first. Numbers and short words are dropped. */
export function keywordsOf(merchant: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const word of merchantKeyOf(merchant).split(" ")) {
    if (word.length < 3 || /^\p{N}+$/u.test(word) || STOP_WORDS.has(word) || seen.has(word)) continue;
    seen.add(word);
    out.push(word);
  }
  return out.slice(0, 6);
}

const isCategory = (c: string): c is Category => (CATEGORIES as readonly string[]).includes(c);

/** Keeps only well-formed rules, so a bad row can never break categorising. */
export function cleanRules(rows: ReadonlyArray<{ kind: unknown; key: unknown; category: unknown; hits: unknown }>): CategoryRule[] {
  const out: CategoryRule[] = [];
  for (const r of rows) {
    if ((r.kind !== "merchant" && r.kind !== "keyword") || typeof r.key !== "string" || !r.key) continue;
    if (typeof r.category !== "string" || !isCategory(r.category)) continue;
    const hits = Math.round(Number(r.hits));
    if (!Number.isFinite(hits) || hits < 1) continue;
    out.push({ kind: r.kind, key: r.key, category: r.category, hits: Math.min(hits, MAX_HITS) });
  }
  return out;
}

type Index = { merchant: Map<string, CategoryRule>; keyword: Map<string, CategoryRule> };

function indexOf(rules: readonly CategoryRule[]): Index {
  const merchant = new Map<string, CategoryRule>();
  const keyword = new Map<string, CategoryRule>();
  for (const r of rules) (r.kind === "merchant" ? merchant : keyword).set(r.key, r);
  return { merchant, keyword };
}

/**
 * What the person's earlier choices say about this shop, or null when they say nothing.
 * An exact shop match always wins. Otherwise the words vote, and a tie means "no opinion".
 */
export function suggestCategory(rules: readonly CategoryRule[], merchant: string): Suggestion | null {
  if (!isLearnable(merchant)) return null;
  const index = indexOf(rules);

  const exact = index.merchant.get(merchantKeyOf(merchant)) ?? index.merchant.get(legacyKeyOf(merchant));
  if (exact) return { category: exact.category, source: "merchant", key: exact.key };

  const votes = new Map<Category, { score: number; key: string; best: number }>();
  for (const word of keywordsOf(merchant)) {
    const rule = index.keyword.get(word);
    if (!rule || rule.hits < KEYWORD_MIN_HITS) continue;
    const v = votes.get(rule.category) ?? { score: 0, key: word, best: 0 };
    v.score += rule.hits;
    if (rule.hits > v.best) { v.best = rule.hits; v.key = word; }
    votes.set(rule.category, v);
  }
  const ranked = [...votes.entries()].sort((a, b) => b[1].score - a[1].score);
  if (ranked.length === 0) return null;
  if (ranked.length > 1 && ranked[0][1].score === ranked[1][1].score) return null;
  return { category: ranked[0][0], source: "keyword", key: ranked[0][1].key };
}

/** The category to save: what was learned if anything, otherwise the built-in guess. */
export function categoriseWithRules(rules: readonly CategoryRule[], merchant: string, builtIn: Category): Category {
  return suggestCategory(rules, merchant)?.category ?? builtIn;
}

export type RuleChanges = {
  /** Rules to insert or overwrite (by kind + key). */
  upserts: CategoryRule[];
  /** Rules that no longer say anything. Currently always empty, kept so callers handle both. */
  deletes: Array<{ kind: RuleKind; key: string }>;
};

/**
 * The person set `category` on a transaction from `merchant`. Returns what to store.
 * - The shop rule is set to the new choice (latest wins; repeated agreement raises its score).
 * - Each word agreeing with an existing rule raises it; a word that disagrees lowers it, and flips
 *   once it reaches zero, so one stray correction cannot undo a habit built over many.
 */
export function learnFromCorrection(rules: readonly CategoryRule[], merchant: string, category: Category): RuleChanges {
  const changes: RuleChanges = { upserts: [], deletes: [] };
  if (!isLearnable(merchant) || !isCategory(category)) return changes;
  const index = indexOf(rules);

  const key = merchantKeyOf(merchant);
  const existing = index.merchant.get(key);
  changes.upserts.push({
    kind: "merchant",
    key,
    category,
    hits: existing && existing.category === category ? Math.min(existing.hits + 1, MAX_HITS) : 1,
  });

  keywordsOf(merchant).forEach((word, i) => {
    const weight = i === 0 ? BRAND_WEIGHT : 1;
    const rule = index.keyword.get(word);
    if (!rule) {
      changes.upserts.push({ kind: "keyword", key: word, category, hits: weight });
    } else if (rule.category === category) {
      changes.upserts.push({ kind: "keyword", key: word, category, hits: Math.min(rule.hits + weight, MAX_HITS) });
    } else if (rule.hits - weight > 0) {
      changes.upserts.push({ kind: "keyword", key: word, category: rule.category, hits: rule.hits - weight });
    } else {
      changes.upserts.push({ kind: "keyword", key: word, category, hits: weight });
    }
  });
  return changes;
}

/** Applies changes to a list in memory (what the database will hold afterwards). Used by tests and the form. */
export function applyChanges(rules: readonly CategoryRule[], changes: RuleChanges): CategoryRule[] {
  const id = (r: { kind: RuleKind; key: string }) => `${r.kind}:${r.key}`;
  const map = new Map(rules.map((r) => [id(r), r] as const));
  for (const d of changes.deletes) map.delete(id(d));
  for (const u of changes.upserts) map.set(id(u), u);
  return [...map.values()];
}

/** The rules a person should see and be able to forget: shops, and words that are strong enough to be used. */
export function visibleRules(rules: readonly CategoryRule[]): CategoryRule[] {
  return rules
    .filter((r) => r.kind === "merchant" || r.hits >= KEYWORD_MIN_HITS)
    .sort((a, b) => (a.kind === b.kind ? a.key.localeCompare(b.key) : a.kind === "merchant" ? -1 : 1));
}
