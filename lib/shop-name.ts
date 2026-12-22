/**
 * Shop-name cleanup: "GRAB*A-123", "Grab Malaysia" and "GRABCAR 4471" are one shop, "Grab".
 *
 * Free and simple, no AI and no network. Pure, so it is easy to test and safe to run anywhere.
 * The text the bank sent is never changed in the database: this only works out a clean name to
 * show, to group by and to learn categories from.
 *
 * What it does, in order:
 * 1. Drops payment-processor prefixes ("POS", "Debit card purchase", "SQ *", "PAYPAL *", "www.").
 * 2. A well-known shop at the start of the name (lib/brands.ts) becomes one spelling, whatever follows it.
 *    "Grab" keeps GrabFood and GrabMart apart, because they usually mean a different category.
 * 3. Otherwise: keeps the part before "*", drops reference numbers and store codes ("#1234", "Outlet 12",
 *    "TXN88123", "A-123"), drops company and country tails ("Sdn Bhd", "Malaysia", ".com"), and fixes
 *    ALL CAPS or all lower case. Mixed case that the person typed is left alone.
 */
import { UNKNOWN_MERCHANT } from "@/lib/categories";
import { brandAtStart } from "@/lib/brands";

/** Brands whose name is also an ordinary word. They only count when nothing else is in the name ("Giant Noodle House" is not Giant). */
const WHOLE_NAME_ONLY = new Set(["giant", "guardian", "plus", "astro", "boost", "shell", "subway", "apple", "google"]);

const PREFIXES: RegExp[] = [
  /^(?:pos|eftpos)(?:\s+(?:purchase|debit|credit))?\s*[:*-]?\s+/i,
  /^(?:debit|credit)\s+card(?:\s+(?:purchase|payment))?\s*[:*-]?\s*/i,
  /^(?:card\s+)?(?:purchase|payment|pymt)\s+(?:to|at|for)\s+/i,
  /^(?:paid\s+to|pay(?:ment)?\s+to)\s+/i,
  /^(?:duitnow\s+)?qr(?:\s+pay(?:ment)?)?\s*[:*-]\s*/i,
  /^(?:sq|paypal|pp|sp|ipay88|molpay|razer|2c2p|stripe|adyen)\s*\*\s*/i,
  /^www\./i,
];

/** Words at the end of a name that say nothing about the shop. */
const TAIL_WORDS = new Set(["sdn", "bhd", "berhad", "plt", "malaysia", "msia", "my", "mys", "myr"]);

/** Words that, followed by a code, mark that code as a store number or reference ("Outlet 12", "Ref A123"). */
const LABEL_WORDS = new Set(["store", "outlet", "branch", "stor", "kedai", "cawangan", "cabang", "unit", "lot", "no", "ref", "txn", "trx", "inv", "invoice", "order", "ord", "id", "tid", "mid"]);

/** Short place names and words that are always capitalised. */
const ACRONYMS = new Set(["kl", "pj", "jb", "klcc", "klia", "klia2", "ttdi", "usj", "mrt", "lrt", "atm", "bsn", "ktm", "tng", "kfc", "diy", "uob", "rhb", "cimb", "ocbc", "hsbc", "gx", "pos"]);

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/** A word that is a reference number or store code: 3+ digits alone, or letters mixed with 2+ digits ("A-123", "TXN88123"). */
function isCode(word: string): boolean {
  const w = word.replace(/[^\p{L}\p{N}]/gu, "");
  if (!w) return false;
  const digits = (w.match(/\p{N}/gu) ?? []).length;
  if (digits === w.length) return w.length >= 3;
  return digits >= 2 && w.length >= 4;
}

function titleCase(s: string): string {
  return s.replace(/(^|[\s/-])(\p{L})(\p{L}*)/gu, (_m, sep: string, first: string, rest: string) => {
    const word = (first + rest).toLowerCase();
    return sep + (ACRONYMS.has(word) ? word.toUpperCase() : first.toUpperCase() + word.slice(1));
  });
}

/** Fixes only names that are ALL CAPS or all lower case. Mixed case ("McDonald's", "myNEWS") is left as typed. */
function fixCase(s: string): string {
  const hasUpper = /\p{Lu}/u.test(s);
  const hasLower = /\p{Ll}/u.test(s);
  return hasUpper && hasLower ? s : titleCase(s);
}

function grabName(normalised: string): string {
  if (/^grab ?food\b/.test(normalised)) return "GrabFood";
  if (/^grab ?mart\b/.test(normalised)) return "GrabMart";
  return "Grab";
}

/**
 * The clean name to show for a shop. Never returns an empty string: if nothing is left after
 * cleaning, the original text comes back (trimmed).
 */
export function cleanShopName(raw: string): string {
  const original = squash((raw ?? "").normalize("NFKC").replace(/[’`]/g, "'"));
  if (!original || original === UNKNOWN_MERCHANT) return original;

  let s = original;
  for (let i = 0; i < 3; i++) {
    const before = s;
    for (const re of PREFIXES) s = s.replace(re, "");
    if (s === before) break;
  }
  s = squash(s);
  if (!s) return original;

  // A well-known shop at the start of the name: one spelling for every variant.
  const hit = brandAtStart(s);
  if (hit && hit.brand.kind !== "bank") {
    const code = hit.rest.split(" ").filter((w) => w && !isCode(w) && !TAIL_WORDS.has(w) && !LABEL_WORDS.has(w));
    if (!WHOLE_NAME_ONLY.has(hit.brand.id) || code.length === 0) {
      return hit.brand.id === "grab" ? grabName(s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()) : hit.brand.name;
    }
  }

  // "SHOPNAME*INV88123": the name is what comes before the star.
  const parts = s.split("*").map((p) => p.trim()).filter(Boolean);
  s = parts[0] ?? s;

  s = s.replace(/#\S*/g, " ").replace(/\.com(?:\.my)?\b/gi, " ");
  const words = s.split(/\s+/).filter(Boolean);
  const kept: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const bare = words[i].toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    if (LABEL_WORDS.has(bare) && i + 1 < words.length && /\p{N}/u.test(words[i + 1])) { i++; continue; }
    if (isCode(words[i]) && (kept.length > 0 || i < words.length - 1)) continue;
    kept.push(words[i]);
  }
  while (kept.length > 1 && TAIL_WORDS.has(kept[kept.length - 1].toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""))) kept.pop();

  s = squash(kept.join(" ")).replace(/^[\s\-–—,.:;/\\|*_]+|[\s\-–—,.:;/\\|*_]+$/g, "");
  if (!s) return original;
  return fixCase(s);
}

/** The lower-case words of the clean name, one space apart: the same for every variant of one shop. */
export function shopKeyOf(raw: string): string {
  return cleanShopName(raw).toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 120);
}

/** What to show for a stored name: the clean one, and the original text only when it differs. */
export function shopDisplay(raw: string): { name: string; original: string | null } {
  const name = cleanShopName(raw);
  const original = squash(raw ?? "");
  return { name, original: original && original !== name ? original : null };
}
