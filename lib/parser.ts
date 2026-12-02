/**
 * Aturan transaction parser.
 *
 * Pure TypeScript: regular expressions and keyword lists only. No network, no AI.
 * It never invents data. If an amount, currency, merchant or date isn't in the
 * text, the field is null (or "Unknown Merchant") and a warning explains why.
 */
import {
  UNKNOWN_MERCHANT,
  type Category,
  type PaymentMethod,
  type SupportedCurrency,
} from "@/lib/categories";

export type Confidence = "high" | "medium" | "low";

export type ParseResult = {
  /** "transaction": looks like money leaving the account. "promotional": marketing. "not_expense": refund/credit/etc. "unrecognised": no usable amount. */
  kind: "transaction" | "promotional" | "not_expense" | "unrecognised";
  /** Decimal string with 2 places (e.g. "1250.00"), or null if not found. IDR may have 0 decimals in the text but is still normalised to 2 places. */
  amount: string | null;
  currency: SupportedCurrency | null;
  merchant: string;
  merchantFound: boolean;
  paymentMethod: PaymentMethod | null;
  category: Category;
  /** ISO timestamp if a date/time is written in the message, otherwise null (caller decides, e.g. time received). */
  transactionDate: string | null;
  confidence: Confidence;
  warnings: string[];
  /** True only when every essential field is present and unambiguous. Ingestion saves nothing otherwise. */
  canAutoSave: boolean;
};

export type ParseOptions = {
  /** Notification source label, e.g. "Maybank Notification". Used only as a hint. */
  source?: string;
  /** IANA time zone used to interpret dates written in the message. */
  timeZone?: string;
};

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

function normaliseText(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/ /g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

function hasWord(haystack: string, pattern: RegExp): boolean {
  return pattern.test(haystack);
}

// ---------------------------------------------------------------------------
// Amount + currency
// ---------------------------------------------------------------------------

type AmountCandidate = {
  value: string; // normalised "1234.50"
  currency: SupportedCurrency | null;
  currencyToken: string;
  index: number;
  isBalance: boolean;
};

const NUM_GROUPED = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?`; // 1,250.00
const NUM_SPACED = String.raw`\d{1,3}(?: \d{3})+\.\d{2}`; // 1 250.00 (needs decimals to avoid swallowing other numbers)
const NUM_PLAIN = String.raw`\d+(?:\.\d{1,2})?`; // 1250.00 / 14.90 / 14
const NUM = `(?:${NUM_GROUPED}|${NUM_SPACED}|${NUM_PLAIN})`;
// IDR uses dots for thousands: Rp 50.000 / Rp 1.250.000,00
const NUM_IDR = String.raw`(?:\d{1,3}(?:\.\d{3})+(?:,\d{2})?|\d+(?:,\d{2})?)`;

const CURRENCY_PREFIX: Array<{ re: RegExp; currency: SupportedCurrency | null; token: string }> = [
  { re: new RegExp(String.raw`\b(?:RM|MYR)\s?(${NUM})(?![\d,])`, "gi"), currency: "MYR", token: "RM" },
  { re: new RegExp(String.raw`(?:\bS\$|\bSGD\s?)(${NUM})(?![\d,])`, "gi"), currency: "SGD", token: "S$" },
  { re: new RegExp(String.raw`(?:\bUS\$|\bUSD\s?)(${NUM})(?![\d,])`, "gi"), currency: "USD", token: "USD" },
  { re: new RegExp(String.raw`(?:\bRp\.?|\bIDR)\s?(${NUM_IDR})(?![\d.,])`, "gi"), currency: "IDR", token: "Rp" },
  // Bare "$" (not part of S$ / US$) is ambiguous on its own.
  { re: new RegExp(String.raw`(?<![A-Za-z])\$\s?(${NUM})(?![\d,])`, "g"), currency: null, token: "$" },
];

const CURRENCY_SUFFIX = new RegExp(String.raw`(?<![\d.,])(${NUM})\s?(MYR|SGD|USD|IDR)\b`, "gi");

const BALANCE_CONTEXT = /\b(?:bal(?:ance)?|available|avail\.?|remaining|outstanding|credit limit|limit|ledger)\b[^.\n]{0,20}$/i;
const BALANCE_AFTER = /^[^\d\n]{0,3}(?:\s*(?:is\s+)?(?:left|remaining|available|balance))/i;

function normaliseNumber(text: string, currency: SupportedCurrency | null): string | null {
  let cleaned: string;
  if (currency === "IDR") {
    cleaned = text.replace(/\./g, "").replace(",", ".");
  } else {
    cleaned = text.replace(/[ ,]/g, "");
  }
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n >= 1e10) return null; // numeric(12,2) limit
  return n.toFixed(2);
}

function findAmountCandidates(text: string): AmountCandidate[] {
  const out: AmountCandidate[] = [];
  const seen = new Set<number>();

  const push = (match: RegExpExecArray, numberText: string, currency: SupportedCurrency | null, token: string) => {
    if (seen.has(match.index)) return;
    const value = normaliseNumber(numberText, currency);
    if (!value) return;
    seen.add(match.index);
    const before = text.slice(Math.max(0, match.index - 40), match.index);
    const after = text.slice(match.index + match[0].length, match.index + match[0].length + 25);
    out.push({
      value,
      currency,
      currencyToken: token,
      index: match.index,
      isBalance: BALANCE_CONTEXT.test(before) || BALANCE_AFTER.test(after),
    });
  };

  for (const { re, currency, token } of CURRENCY_PREFIX) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      // Skip the bare "$" match that is really the tail of "S$" or "US$".
      if (token === "$" && /(?:S|US)$/i.test(text.slice(Math.max(0, m.index - 2), m.index))) continue;
      push(m, m[1], currency, token);
    }
  }
  CURRENCY_SUFFIX.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = CURRENCY_SUFFIX.exec(text))) {
    const currency = m[2].toUpperCase() as SupportedCurrency;
    push(m, m[1], currency, currency);
  }
  return out.sort((a, b) => a.index - b.index);
}

/** Decides what a bare "$" means from context. Never guesses without a signal. */
function resolveDollar(text: string, source: string): SupportedCurrency | null {
  const ctx = `${text} ${source}`;
  if (/\b(?:USD|US\$|U\.S\.)\b/i.test(ctx)) return "USD";
  if (/\b(?:SGD|S\$|PayNow|PayLah|DBS|POSB|OCBC|UOB|Singapore)\b/i.test(ctx)) return "SGD";
  return null;
}

// ---------------------------------------------------------------------------
// Merchant
// ---------------------------------------------------------------------------

const AMT_FRAGMENT = String.raw`(?:RM|MYR|S\$|SGD|US\$|USD|Rp\.?|IDR|\$)\s?\d[\d.,\s]*?`;

const MERCHANT_LEADS = [
  // "You paid RM8.50 to X", "Payment of RM3.00 to X", "Transfer of S$6.50 to X"
  String.raw`(?:paid|pay|payment(?:\s+of)?|sent|transfer(?:red)?(?:\s+of)?|duitnow(?:\s+qr)?(?:\s+payment)?(?:\s+of)?)\s+${AMT_FRAGMENT}\s+to`,
  String.raw`duitnow(?:\s+qr)?\s+payment\s+to`,
  String.raw`paynow(?:\s+transfer)?\s+to`,
  String.raw`payment\s+(?:made\s+)?to`,
  String.raw`paid\s+to`,
  String.raw`transfer(?:red)?\s+to`,
  String.raw`sent\s+to`,
  String.raw`spent\s+at`,
  String.raw`purchase\s+at`,
  String.raw`purchased\s+at`,
  String.raw`transaction\s+at`,
  String.raw`charged\s+(?:by|at)`,
  String.raw`(?:used|spent|paid)\s+(?:on|for)\s+(?:a\s+)?purchase\s+at`,
  String.raw`order(?:ed)?\s+from`,
  String.raw`at`,
  String.raw`merchant\s*:`,
  String.raw`to\s*:`,
];

/** Words/fields that end a merchant name. */
const MERCHANT_STOP = new RegExp(
  [
    String.raw`[,;|\n]`,
    String.raw`\.\s`,
    String.raw`\.$`,
    String.raw`\s-\s`,
    String.raw`\sof\s+(?:RM|MYR|SGD|S\$|USD|US\$|Rp|IDR|\$|\d)`,
    String.raw`\s(?:on|using|via|with|from|for|by|at|ref(?:erence)?|ref\.?\s?no|txn|trx|card|acct|account|a\/c|date|time|bal(?:ance)?|avail(?:able)?|remaining|if|is|was|has|have|please|pls|call|amount|amt|thank|thanks|successful|successfully|approved)\b`,
    String.raw`\s(?:RM|MYR|SGD|USD|IDR|S\$|US\$|Rp)\s?\d`,
    String.raw`\s\$\s?\d`,
    String.raw`\s\d{1,2}[\/\-]\d{1,2}`,
    String.raw`\s\d{1,2}:\d{2}`,
    String.raw`[!?]`,
  ].join("|"),
  "i",
);

function cleanMerchant(raw: string): string | null {
  let m = raw.split(MERCHANT_STOP)[0] ?? "";
  m = m.replace(/^["'(\[]+|["')\].:\-\s]+$/g, "").trim();
  m = m.replace(/\s{2,}/g, " ");
  if (m.length < 2) return null;
  if (!/[A-Za-z]/.test(m)) return null; // pure numbers / refs
  if (/^(?:your|you|the|a|an|my|this|card|account|merchant)$/i.test(m)) return null;
  if (m.length > 80) m = m.slice(0, 80).trim();
  return m;
}

function findMerchant(text: string): string | null {
  // Try specific leads first so "spent at X" beats a later "at 14:00".
  for (const lead of MERCHANT_LEADS) {
    const re = new RegExp(String.raw`(?:^|[\s,(])${lead}\s+(.+)`, "i");
    const match = re.exec(text);
    if (match) {
      const cleaned = cleanMerchant(match[1]);
      if (cleaned) return cleaned;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Payment method
// ---------------------------------------------------------------------------

function findPaymentMethod(text: string, source: string): PaymentMethod | null {
  const t = `${text} ${source}`.toLowerCase();
  if (/duitnow\s*qr/.test(t)) return "DuitNow QR";
  if (/\bpaynow\b/.test(t)) return "PayNow";
  if (/apple\s*pay/.test(t)) return "Apple Pay";
  if (/auto[\s-]?debit|standing instruction|direct debit/.test(t)) return "Auto-Debit";
  if (/\bgrab\s*pay\b/.test(t)) return "GrabPay";
  if (/touch\s*['’]?\s*n\s*['’]?\s*go|\btng\b|tng\s*ewallet/.test(t)) return "Touch 'n Go eWallet";
  if (/\bsetel\b/.test(t)) return "Setel";
  if (/\bboost\b/.test(t)) return "Boost";
  if (/\bshopee\s*pay\b/.test(t)) return "ShopeePay";
  if (/\b(?:debit|credit)\s+card\b|\bcard\s+(?:ending|no\.?|number)|\bvisa\b|\bmastercard\b|\bamex\b|\bcard\b/.test(t)) return "Card";
  if (/\bduitnow\b|\bibg\b|\bgiro\b|\bfpx\b|instant transfer|fund transfer|bank transfer|\btransfer(?:red)?\b|\bfast\b transfer/.test(t)) return "Bank Transfer";
  return null;
}

// ---------------------------------------------------------------------------
// Category
// ---------------------------------------------------------------------------

const CATEGORY_KEYWORDS: Array<[Category, RegExp]> = [
  // Food first so "GrabFood" isn't read as Transport.
  ["Food & Drink", /\b(?:grab\s?food|food\s?panda|shopee\s?food|mcdonald'?s|mcd|kfc|starbucks|tealive|zus\s?coffee|chagee|secret recipe|subway|domino'?s|pizza hut|burger king|texas chicken|nando'?s|sushi king|oldtown|old town|marry? ?brown|baskin|coffee|kopi|cafe|caf[eé]|restaurant|restoran|bistro|kitchen|bakery|food|mamak|nasi|bubble tea|boba|dining|eatery)\b/i],
  ["Groceries", /\b(?:grab\s?mart|panda\s?mart|lotus'?s|tesco|aeon(?! ?(?:cinema|credit))|jaya grocer|nsk|mydin|giant|cold storage|village grocer|econsave|speedmart|99 speedmart|ntuc|fairprice|sheng siong|giant|hero|grocer(?:y|ies)?|supermarket|hypermarket|pasar|mart)\b/i],
  ["Fuel", /\b(?:setel|petrol|petronas|petron|shell|caltex|bhp|esso|primax|ron ?9[5-7]|diesel|fuel|gas station|petrol station)\b/i],
  ["Tolls & Parking", /\b(?:tolls?|plus ?(?:highway|expressway|malaysia)|smart ?tag|rfid|e-?pass|lpt2?|ldp|lde|kesas|nkve|sprint expressway|parking|car ?park|jom ?parking|flexi ?parking)\b/i],
  ["Transport", /\b(?:grab(?:\s?(?:car|bike|taxi|share|ride|express))?(?!\s?(?:food|pay|mart))|uber|gojek|bolt|indrive|airasia ride|rapid ?kl|mrt|lrt|ktm|ets|taxi|bus|train|comfortdelgro|ez-?link|simplygo)\b/i],
  ["Bills & Utilities", /\b(?:tnb|tenaga|unifi|tm net|telekom|maxis|celcom|digi|celcomdigi|u ?mobile|yes 4g|time dotcom|astro|indah water|syabas|air selangor|water|electric(?:ity)?|utilit(?:y|ies)|insurance|takaful|prepaid|postpaid|reload|bill|singtel|starhub|m1|sp services)\b/i],
  ["Entertainment", /\b(?:netflix|spotify|disney\+?|disney plus|youtube premium|apple music|hbo|viu|iqiyi|cinema|gsc|tgv|mbo|golden screen|steam|playstation|psn|xbox|nintendo|concert|ticket(?:s)?|karaoke|bowling|game|games)\b/i],
  ["Shopping", /\b(?:shopee(?!\s?food)|lazada|ikea|zalora|uniqlo|h&m|zara|amazon|taobao|temu|shein|mr\.? ?diy|watsons|guardian|decathlon|courts|harvey norman|apple store|mall|store|shop|boutique)\b/i],
];

function categorise(merchant: string | null, text: string): Category {
  const target = merchant ?? "";
  for (const [category, re] of CATEGORY_KEYWORDS) {
    if (target && re.test(target)) return category;
  }
  // No match on the merchant: look at the whole message, but only for strong brand names.
  for (const [category, re] of CATEGORY_KEYWORDS) {
    if (!target && re.test(text)) return category;
  }
  return "Other";
}

// ---------------------------------------------------------------------------
// Promotional / debit / credit signals
// ---------------------------------------------------------------------------

const PROMO = /\b(?:win|winner|won|cashback|cash back|voucher|promo(?:tion)?|promo code|lucky draw|claim now|claim your|reward points?|bonus points?|redeem|limited time|exclusive offer|special offer|sign up|apply now|t&c apply|deal|deals|sale|giveaway|free gift)\b|\d+\s?%\s?off\b/i;

const DEBIT = /\b(?:spent|paid|payment(?:\s+of|\s+to|\s+made|\s+successful)?|purchase[ds]?|debited|charged|deducted|withdrawn|withdrawal|transferred|transfer(?:\s+of|\s+to)|sent|transaction(?:\s+of|\s+at|\s+approved|\s+successful)|used\s+(?:at|for)|auto[\s-]?debit)\b/i;

const CREDIT = /\b(?:received|credited|refund(?:ed)?|reversal|reversed|cash ?back credited|incoming|deposit(?:ed)?|top(?:ped)?[\s-]?up\b|has been (?:added|credited))\b/i;

const FAILED = /\b(?:declined|failed|unsuccessful|rejected|cancel(?:led|ed))\b/i;

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

/** Offset (minutes) of `timeZone` from UTC at the given UTC instant. */
function tzOffsetMinutes(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - utcMs) / 60000);
}

/** Converts a wall-clock time in `timeZone` to a UTC ISO string. */
export function zonedTimeToIso(y: number, mo: number, d: number, h: number, mi: number, s: number, timeZone: string): string | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59) return null;
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  const check = new Date(guess);
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null; // e.g. 31/02
  const offset = tzOffsetMinutes(guess, timeZone);
  return new Date(guess - offset * 60000).toISOString();
}

function findDate(text: string, timeZone: string): { iso: string | null; hadTime: boolean } {
  let y: number | undefined, mo: number | undefined, d: number | undefined;
  let m: RegExpExecArray | null;

  if ((m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(text))) {
    [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  } else if ((m = /\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2}|\d{4})\b/.exec(text))) {
    // Malaysia/Singapore convention: day first.
    d = Number(m[1]);
    mo = Number(m[2]);
    y = Number(m[3].length === 2 ? `20${m[3]}` : m[3]);
  } else if ((m = /\b(\d{1,2})[\s\-]?(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*[\s\-,]*(\d{4}|\d{2})\b/i.exec(text))) {
    d = Number(m[1]);
    mo = MONTHS[m[2].toLowerCase()];
    y = Number(m[3].length === 2 ? `20${m[3]}` : m[3]);
  }
  if (y === undefined || mo === undefined || d === undefined) return { iso: null, hadTime: false };

  let h = 0, mi = 0, s = 0, hadTime = false;
  const t = /\b(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?\b/i.exec(text);
  if (t) {
    h = Number(t[1]);
    mi = Number(t[2]);
    s = t[3] ? Number(t[3]) : 0;
    const ampm = t[4]?.toLowerCase();
    if (ampm === "pm" && h < 12) h += 12;
    if (ampm === "am" && h === 12) h = 0;
    hadTime = true;
  }
  return { iso: zonedTimeToIso(y, mo, d, h, mi, s, timeZone), hadTime };
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

export function parseTransaction(rawText: string, options: ParseOptions = {}): ParseResult {
  const source = options.source ?? "";
  const timeZone = options.timeZone ?? "Asia/Kuala_Lumpur";
  const text = normaliseText(rawText);
  const warnings: string[] = [];

  const isPromo = hasWord(text, PROMO);
  const isDebit = hasWord(text, DEBIT);
  const isCredit = hasWord(text, CREDIT) && !/\b(?:spent|paid|debited|charged|purchase)\b/i.test(text);
  const isFailed = hasWord(text, FAILED);

  // --- amount & currency ---
  const candidates = findAmountCandidates(text);
  const spendCandidates = candidates.filter((c) => !c.isBalance);
  if (candidates.length > spendCandidates.length) {
    warnings.push("Ignored a balance or limit amount in the message.");
  }

  let amount: string | null = null;
  let currency: SupportedCurrency | null = null;
  let ambiguousAmount = false;

  const distinct = [...new Map(spendCandidates.map((c) => [`${c.currencyToken}:${c.value}`, c])).values()];
  if (distinct.length === 0) {
    warnings.push(candidates.length ? "Only a balance amount was found, not a spend amount." : "No amount with a currency was found.");
  } else {
    if (distinct.length > 1) {
      ambiguousAmount = true;
      warnings.push("More than one amount was found. Please check which one you spent.");
    }
    const chosen = distinct[0];
    amount = chosen.value;
    currency = chosen.currency;
    if (chosen.currencyToken === "$") {
      currency = resolveDollar(text, source);
      if (currency) {
        warnings.push(`"$" was read as ${currency} from context. Please confirm.`);
      } else {
        warnings.push('"$" could mean several currencies. Please choose the currency.');
      }
    }
  }

  // --- merchant / payment / category / date ---
  const merchantFound = findMerchant(text);
  const merchant = merchantFound ?? UNKNOWN_MERCHANT;
  if (!merchantFound) warnings.push("No merchant name was found.");

  const paymentMethod = findPaymentMethod(text, source);
  const category = categorise(merchantFound, text);

  const date = findDate(text, timeZone);
  if (date.iso && !date.hadTime) warnings.push("The message has a date but no time.");

  // --- classification ---
  let kind: ParseResult["kind"];
  if (isFailed) {
    kind = "not_expense";
    warnings.push("The message says the transaction failed or was cancelled.");
  } else if (isCredit && !isDebit) {
    kind = "not_expense";
    warnings.push("This looks like money coming in (refund, credit or transfer received), not spending.");
  } else if (isPromo && !isDebit) {
    kind = "promotional";
  } else if (!amount && !currency && candidates.length === 0) {
    kind = isPromo ? "promotional" : "unrecognised";
  } else {
    kind = "transaction";
    if (isPromo) warnings.push("The message also contains promotional wording.");
    if (!isDebit) warnings.push("The message doesn't clearly say money was spent.");
  }

  // --- confidence ---
  let confidence: Confidence;
  if (kind !== "transaction" || !amount || !currency || ambiguousAmount) {
    confidence = "low";
  } else if (merchantFound && isDebit && !warnings.some((w) => w.startsWith('"$"'))) {
    confidence = "high";
  } else {
    confidence = "medium";
  }

  const canAutoSave = kind === "transaction" && amount !== null && currency !== null && !ambiguousAmount && isDebit;

  return {
    kind,
    amount,
    currency,
    merchant,
    merchantFound: merchantFound !== null,
    paymentMethod,
    category,
    transactionDate: date.iso,
    confidence,
    warnings,
    canAutoSave,
  };
}

/** Same normalisation as the database's generated merchant_normalized column. */
export function normaliseMerchant(merchant: string): string {
  return merchant.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
}
