/**
 * "Ask your data": answers a short typed question from the person's own records.
 *
 * Fixed rules only, no AI service and no network. A question is split into
 *   - what is wanted (a total, a count, the biggest purchase, the top category or shop, money received),
 *   - which shop or category it is about (matched against the shop names already in the records),
 *   - which period (a month, "last month", "this week", "last 30 days", a year, ...).
 * and answered in one plain sentence. Anything that is not understood gets "I can't answer that yet"
 * with example questions, so a wrong guess never looks like a real answer.
 *
 * Pure and deterministic: callers pass the rows and "now". Rows are already in one currency (ringgit).
 */
// Shop names are compared by their cleaned key, so "GRAB*A-123" and "Grab Malaysia" are one shop.
import { keywordsOf, merchantKeyOf } from "@/lib/categoriser";
import { cleanShopName } from "@/lib/shop-name";
import { UNKNOWN_MERCHANT, type Category } from "@/lib/categories";
import { addMonths, currentYearMonth, dayKeyOf, monthKey, partsInZone, type YearMonth } from "@/lib/dates";
import { formatMoney, toCents } from "@/lib/money";
import { entryTypeOf, type ExpenseRow } from "@/lib/stats";

export type AskContext = { now: number; timeZone: string; currency: string };

export type AskReply =
  | { kind: "answer"; text: string }
  | { kind: "unsure"; text: string; note?: string; examples: string[] };

export const EXAMPLE_QUESTIONS = [
  "How much did I spend on Grab in November?",
  "How much on food last month?",
  "How many times did I go to Shopee this year?",
  "What was my biggest purchase this week?",
  "Where did I spend the most last month?",
  "How much did I receive this month?",
];

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTH_WORDS = new Map<string, number>();
MONTH_NAMES.forEach((name, i) => {
  const w = name.toLowerCase();
  MONTH_WORDS.set(w, i + 1);
  MONTH_WORDS.set(w.slice(0, 3), i + 1);
});
MONTH_WORDS.set("sept", 9);

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Words that are part of asking, never a shop name. */
const FILLER = new Set(`
how much many did do does i me my we the a an of on at in for to from was were is are am have has had spend spent spending
pay paid payment payments cost costs total money rm myr ringgit times time transactions transaction purchase purchases
expense expenses bought buy get got go went and or with by all so far ever altogether overall what whats which where who
show tell give can you please it that this last next past week weeks month months year years day days today yesterday then
there been be any some more only just shop shops store stores merchant merchants place places most top biggest largest
highest single one category categories expensive received receive receiving income earn earned salary count number often per
average daily spent eat ate order ordered orders usually really actually about into out up
`.split(/\s+/).filter(Boolean));

/** Words that must never match a shop on their own (a shop called "Total" or "May" would swallow questions). */
const NEVER_A_SHOP = new Set([...FILLER, ...MONTH_WORDS.keys(), "food", "drink", "drinks", "fuel", "petrol", "toll", "tolls", "parking", "groceries", "grocery", "bills", "bill", "shopping", "transport", "entertainment", "other"]);

const CATEGORY_WORDS: Array<{ category: Category; words: string[]; phrases: string[] }> = [
  { category: "Food & Drink", words: ["food", "foods", "drink", "drinks", "makan", "restaurant", "restaurants", "cafe", "cafes", "coffee", "dining", "meals", "meal"], phrases: ["food and drink", "food drink", "food and drinks"] },
  { category: "Transport", words: ["transport", "transportation", "rides", "ride", "taxi", "commute", "ehailing"], phrases: ["e hailing"] },
  { category: "Fuel", words: ["fuel", "petrol", "diesel"], phrases: [] },
  { category: "Tolls & Parking", words: ["toll", "tolls", "parking"], phrases: ["tolls and parking", "toll and parking", "toll parking"] },
  { category: "Groceries", words: ["groceries", "grocery"], phrases: [] },
  { category: "Bills & Utilities", words: ["bills", "bill", "utilities", "utility", "electricity"], phrases: ["bills and utilities", "bills utilities"] },
  { category: "Shopping", words: ["shopping", "clothes", "clothing"], phrases: [] },
  { category: "Entertainment", words: ["entertainment", "movies", "movie", "cinema", "games"], phrases: [] },
  { category: "Other", words: ["uncategorised", "uncategorized", "others"], phrases: [] },
];

// ---------- periods ----------

type Period = {
  /** First day, "YYYY-MM-DD". */
  from: string;
  /** Day after the last day, "YYYY-MM-DD". */
  to: string;
  /** How it reads in a sentence: "in November", "last month", "today". */
  phrase: string;
  /** True when the question named no period and "this month" was assumed. */
  assumed: boolean;
};

const ALL_TIME: Pick<Period, "from" | "to"> = { from: "0000-01-01", to: "9999-12-31" };

function shiftDay(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function monthPeriod(ym: YearMonth, phrase: string, assumed = false): Period {
  return { from: `${monthKey(ym)}-01`, to: `${monthKey(addMonths(ym, 1))}-01`, phrase, assumed };
}

function yearPeriod(year: number, phrase: string): Period {
  return { from: `${year}-01-01`, to: `${year + 1}-01-01`, phrase, assumed: false };
}

/** Lower-case words, one space apart. Not the shop key: that drops numbers such as "2025" or "30". */
function plainWords(text: string): string {
  return text.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

const hasPhrase = (padded: string, phrase: string) => padded.includes(` ${phrase} `);

function findPeriod(tokens: string[], ctx: AskContext): { period: Period; used: Set<string> } | { error: string } {
  const padded = ` ${tokens.join(" ")} `;
  const today = dayKeyOf(ctx.now, ctx.timeZone);
  const cur = currentYearMonth(ctx.now, ctx.timeZone);
  const used = new Set<string>();
  const mark = (...words: string[]) => words.forEach((w) => used.add(w));

  const days = /\b(?:last|past) (\d{1,3}) days?\b/.exec(padded);
  if (days) {
    const n = Number(days[1]);
    if (n < 1 || n > 366) return { error: "days" };
    mark(days[1]);
    return { period: { from: shiftDay(today, -(n - 1)), to: shiftDay(today, 1), phrase: `in the last ${n} day${n === 1 ? "" : "s"}`, assumed: false }, used };
  }
  if (hasPhrase(padded, "all time") || hasPhrase(padded, "altogether") || hasPhrase(padded, "ever") || hasPhrase(padded, "so far ever")) {
    mark("all", "time", "altogether", "ever");
    return { period: { ...ALL_TIME, phrase: "altogether", assumed: false }, used };
  }
  if (hasPhrase(padded, "today")) return { period: { from: today, to: shiftDay(today, 1), phrase: "today", assumed: false }, used };
  if (hasPhrase(padded, "yesterday")) return { period: { from: shiftDay(today, -1), to: today, phrase: "yesterday", assumed: false }, used };

  const weekday = partsInZone(ctx.now, ctx.timeZone).weekday;
  const monday = shiftDay(today, -((weekday + 6) % 7));
  if (hasPhrase(padded, "this week")) return { period: { from: monday, to: shiftDay(monday, 7), phrase: "this week", assumed: false }, used };
  if (hasPhrase(padded, "last week")) return { period: { from: shiftDay(monday, -7), to: monday, phrase: "last week", assumed: false }, used };
  if (hasPhrase(padded, "this month")) return { period: monthPeriod(cur, "this month"), used };
  if (hasPhrase(padded, "last month")) return { period: monthPeriod(addMonths(cur, -1), "last month"), used };
  if (hasPhrase(padded, "this year")) return { period: yearPeriod(cur.year, "this year"), used };
  if (hasPhrase(padded, "last year")) return { period: yearPeriod(cur.year - 1, "last year"), used };

  // A month name, with or without a year. "may" is also a verb, so it needs "in", "for" or a year next to it.
  const yearAt = (i: number) => (/^20\d\d$/.test(tokens[i] ?? "") ? Number(tokens[i]) : null);
  const monthHits: Array<{ i: number; month: number }> = [];
  tokens.forEach((t, i) => {
    const month = MONTH_WORDS.get(t);
    if (!month) return;
    if (t === "may" && !(yearAt(i + 1) || ["in", "for", "during", "of"].includes(tokens[i - 1] ?? ""))) return;
    monthHits.push({ i, month });
  });
  if (monthHits.length > 1) return { error: "several months" };
  if (monthHits.length === 1) {
    const { i, month } = monthHits[0];
    const year = yearAt(i + 1) ?? yearAt(i - 1) ?? (month > cur.month ? cur.year - 1 : cur.year);
    mark(tokens[i], String(year));
    const name = MONTH_NAMES[month - 1];
    return { period: monthPeriod({ year, month }, `in ${name}${year === cur.year ? "" : ` ${year}`}`), used };
  }
  const years = tokens.filter((t) => /^20\d\d$/.test(t));
  if (years.length > 1) return { error: "several years" };
  if (years.length === 1) {
    mark(years[0]);
    return { period: yearPeriod(Number(years[0]), `in ${years[0]}`), used };
  }
  return { period: monthPeriod(cur, "this month", true), used };
}

// ---------- shops and categories ----------

type ShopIndex = Array<{ key: string; brand: string | null; words: Set<string>; names: Map<string, number> }>;

function indexShops(rows: ExpenseRow[]): ShopIndex {
  const byKey = new Map<string, ShopIndex[number]>();
  for (const r of rows) {
    if (!r.merchant || r.merchant === UNKNOWN_MERCHANT) continue;
    const key = merchantKeyOf(r.merchant);
    if (key.length < 2) continue;
    let shop = byKey.get(key);
    if (!shop) {
      const words = keywordsOf(r.merchant);
      shop = { key, brand: key.split(" ")[0] || null, words: new Set(words), names: new Map() };
      byKey.set(key, shop);
    }
    shop.names.set(r.merchant, (shop.names.get(r.merchant) ?? 0) + 1);
  }
  return [...byKey.values()];
}

const displayName = (shop: ShopIndex[number]) => cleanShopName([...shop.names.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0]);

function findCategories(tokens: string[]): { categories: Category[]; used: Set<string> } {
  const padded = ` ${tokens.join(" ")} `;
  const used = new Set<string>();
  const found: Category[] = [];
  for (const c of CATEGORY_WORDS) {
    const phrases = [...c.phrases, plainWords(c.category)];
    const phrase = phrases.find((p) => hasPhrase(padded, p));
    if (phrase) {
      phrase.split(" ").forEach((w) => used.add(w));
      found.push(c.category);
      continue;
    }
    const word = c.words.find((w) => tokens.includes(w));
    if (word) { used.add(word); found.push(c.category); }
  }
  return { categories: found, used };
}

/**
 * Shops named in the question. Order: the whole shop name ("grab food" also finds "GrabFood"), then its
 * brand word ("grab" finds Grab, GrabFood and GrabMart), and only when no category was named, any other
 * word of a shop name. `brand` is the word that stood for a group of shops, if one did.
 */
function findShops(tokens: string[], shops: ShopIndex, categoryNamed: boolean): { keys: Set<string>; used: Set<string>; brand: string | null } {
  const padded = ` ${tokens.join(" ")} `;
  const keys = new Set<string>();
  const used = new Set<string>();
  let brand: string | null = null;
  const single = (w: string) => !NEVER_A_SHOP.has(w);
  const joined = tokens.slice(0, -1).map((t, i) => ({ text: t + tokens[i + 1], words: [t, tokens[i + 1]] }));

  for (const s of shops) {
    const multi = s.key.includes(" ");
    if ((multi || single(s.key)) && hasPhrase(padded, s.key)) {
      keys.add(s.key);
      s.key.split(" ").forEach((w) => used.add(w));
    } else if (!multi && single(s.key)) {
      const j = joined.find((x) => x.text === s.key);
      if (j) { keys.add(s.key); j.words.forEach((w) => used.add(w)); }
    }
  }
  if (keys.size > 0) {
    // "grab food" names a longer shop than "grab": keep only the longer one.
    for (const k of [...keys]) if ([...keys].some((o) => o !== k && o.startsWith(k))) keys.delete(k);
    // "grab" means every Grab shop (GrabFood, GrabMart, "Grab Malaysia"...).
    for (const k of [...keys]) {
      if (k.includes(" ") || k.length < 3) continue;
      for (const s of shops) {
        if (s.key === k) continue;
        if (s.brand === k || (k.length >= 4 && s.brand?.startsWith(k))) { keys.add(s.key); brand = k; }
      }
    }
    return { keys, used, brand };
  }

  for (const t of tokens) {
    if (!single(t) || t.length < 3) continue;
    for (const s of shops) {
      if (s.brand === t || (t.length >= 4 && s.brand?.startsWith(t))) { keys.add(s.key); used.add(t); brand = t; }
    }
  }
  if (keys.size > 0 || categoryNamed) return { keys, used, brand };

  for (const t of tokens) {
    if (!single(t) || t.length < 3) continue;
    for (const s of shops) if (s.words.has(t)) { keys.add(s.key); used.add(t); }
  }
  return { keys, used, brand };
}

// ---------- the question ----------

type Intent = "total" | "count" | "biggest" | "top-category" | "top-shop" | "received";

function findIntent(q: string, tokens: string[]): Intent | null {
  const has = (re: RegExp) => re.test(q);
  if (has(/\b(received|receive|income|earned|earn|salary|got paid|money in|deposits?)\b/)) return "received";
  if (has(/\b(biggest|largest|highest|most expensive|priciest)\b/) && !has(/\bcategor/) && !has(/\b(shop|shops|merchant|store|place)\b/)) return "biggest";
  if (has(/\b(biggest|largest|highest|top|most)\b/) && has(/\b(shop|shops|merchant|merchants|store|stores|place|places|vendor)\b/)) return "top-shop";
  if (has(/\b(where|which|what)\b.*\b(most|biggest|top)\b/) || has(/\b(top|biggest|largest) categor/) || has(/\bmost (?:money|spent)\b/) || has(/\bspend (?:the )?most\b/)) {
    return has(/\b(shop|merchant|store|place)\b/) ? "top-shop" : "top-category";
  }
  if (has(/\bhow (many|often)\b/) || has(/\bnumber of\b/) || has(/\bcount\b/)) return "count";
  if (has(/\b(how much|total|spent|spend|spending|cost|costs|paid|pay|expenses?)\b/) || tokens.includes("rm")) return "total";
  return null;
}

const COMPARING = /\b(vs|versus|compare|compared|compares|than|difference|trend|forecast|predict|budget)\b/;

function plain(cents: number, currency: string) {
  return formatMoney(cents, currency).replace(/\u00a0/g, " ");
}

function dayText(iso: string, timeZone: string) {
  const p = partsInZone(iso, timeZone);
  return `${WEEKDAY_NAMES[p.weekday]} ${p.day} ${MONTH_NAMES[p.month - 1].slice(0, 3)}`;
}

function unsure(note?: string): AskReply {
  return { kind: "unsure", text: "I can't answer that yet.", note, examples: EXAMPLE_QUESTIONS };
}

/** Answers `question` from `entries` (spending, money received and top-ups, any order). */
export function answerQuestion(question: string, entries: ExpenseRow[], ctx: AskContext): AskReply {
  const q = plainWords(question.slice(0, 200));
  if (!q) return unsure();
  const tokens = q.split(" ");
  const cur = ctx.currency;

  if (COMPARING.test(q)) return unsure("I can only answer one thing at a time, for one period.");
  const intent = findIntent(q, tokens);

  const rows = entries.filter((r) => r.currency === cur);
  const spending = rows.filter((r) => entryTypeOf(r) === "expense");
  const pool = intent === "received" ? rows.filter((r) => entryTypeOf(r) === "income") : spending;

  const periodFound = findPeriod(tokens, ctx);
  if ("error" in periodFound) return unsure(periodFound.error === "days" ? "Try between 1 and 366 days." : "Ask about one month or one year at a time.");
  const { period, used: periodWords } = periodFound;

  // A word that is part of a shop name ("food" in "Grab Food") is not also a category.
  const shops = findShops(tokens, indexShops(pool.length > 0 ? pool : rows), findCategories(tokens).categories.length > 0);
  const cats = findCategories(tokens.filter((t) => !shops.used.has(t)));

  // Words nobody recognised. With no shop or category found, they are probably a shop that has no records.
  const recognised = new Set([...periodWords, ...cats.used, ...shops.used]);
  const leftover = tokens.filter((t) => !FILLER.has(t) && !MONTH_WORDS.has(t) && !/^\d+$/.test(t) && !recognised.has(t));
  const hasFilter = cats.categories.length > 0 || shops.keys.size > 0;
  if (!hasFilter && leftover.length > 0) {
    return unsure(`I don't know "${leftover.slice(0, 3).join(" ")}" in your records. I can only look up the shops and categories you've already used.`);
  }
  const asksAboutTopic = intent === "top-category" || intent === "top-shop" || intent === "biggest";
  if (!intent && !hasFilter && !asksAboutTopic) return unsure();

  const inPeriod = pool.filter((r) => {
    const day = dayKeyOf(r.transaction_date, ctx.timeZone);
    return day >= period.from && day < period.to;
  });
  const matched = inPeriod.filter((r) => {
    if (cats.categories.length > 0 && !cats.categories.includes(r.category as Category)) return false;
    if (shops.keys.size > 0 && !shops.keys.has(merchantKeyOf(r.merchant))) return false;
    return true;
  });

  const shopNames = shopLabels(indexShops(pool).filter((s) => shops.keys.has(s.key)), shops.brand);
  const topicNames = [...shopNames, ...cats.categories];
  const topic = topicNames.length > 0 ? ` on ${naturalList(topicNames)}` : "";
  const when = period.phrase;
  const cents = matched.reduce((sum, r) => sum + toCents(r.amount), 0);
  const n = matched.length;
  const times = (k: number) => `${k} time${k === 1 ? "" : "s"}`;
  const payments = (k: number) => `${k} payment${k === 1 ? "" : "s"}`;

  switch (intent ?? "total") {
    case "total": {
      if (n === 0) return answer(`I found no spending${topic} ${when}.`);
      return answer(`You spent ${plain(cents, cur)}${topic} ${when}, across ${payments(n)}.`);
    }
    case "received": {
      if (n === 0) return answer(`I found no money received${topic ? ` from ${topicNames.join(" and ")}` : ""} ${when}.`);
      return answer(`You received ${plain(cents, cur)}${topic ? ` from ${topicNames.join(" and ")}` : ""} ${when}, across ${payments(n)}.`);
    }
    case "count": {
      if (n === 0) return answer(`I found no payments${topic} ${when}.`);
      if (cats.categories.length === 0 && shopNames.length > 0) return answer(`You paid ${naturalList(shopNames)} ${times(n)} ${when}, ${plain(cents, cur)} in total.`);
      return answer(`You made ${payments(n)}${topicNames.length > 0 ? ` for ${naturalList(topicNames)}` : ""} ${when}, ${plain(cents, cur)} in total.`);
    }
    case "biggest": {
      if (n === 0) return answer(`I found no spending${topic} ${when}.`);
      const top = [...matched].sort((a, b) => toCents(b.amount) - toCents(a.amount) || b.transaction_date.localeCompare(a.transaction_date))[0];
      const where = top.merchant && top.merchant !== UNKNOWN_MERCHANT ? ` at ${top.merchant}` : "";
      return answer(`Your biggest purchase${topic} ${when} was ${plain(toCents(top.amount), cur)}${where} on ${dayText(top.transaction_date, ctx.timeZone)}.`);
    }
    case "top-category": {
      if (n === 0) return answer(`I found no spending ${when}.`);
      const sums = new Map<string, number>();
      for (const r of matched) sums.set(r.category, (sums.get(r.category) ?? 0) + toCents(r.amount));
      const [name, top] = [...sums.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
      const share = cents > 0 ? Math.round((top / cents) * 100) : 0;
      return answer(`Most of your money ${when} went to ${name}: ${plain(top, cur)}, ${share}% of the ${plain(cents, cur)} you spent.`);
    }
    case "top-shop": {
      if (n === 0) return answer(`I found no spending ${when}.`);
      const shopsIn = indexShops(matched);
      const sums = new Map<string, { cents: number; count: number }>();
      for (const r of matched) {
        const key = merchantKeyOf(r.merchant);
        if (!shopsIn.some((s) => s.key === key)) continue; // unnamed shops are not a shop
        const s = sums.get(key) ?? { cents: 0, count: 0 };
        s.cents += toCents(r.amount); s.count += 1;
        sums.set(key, s);
      }
      const best = [...sums.entries()].sort((a, b) => b[1].cents - a[1].cents || a[0].localeCompare(b[0]))[0];
      if (!best) return answer(`I found no shop names ${when}.`);
      const shop = shopsIn.find((s) => s.key === best[0])!;
      return answer(`Your top shop ${when} was ${displayName(shop)}: ${plain(best[1].cents, cur)} across ${payments(best[1].count)}.`);
    }
  }
}

function answer(text: string): AskReply {
  return { kind: "answer", text };
}

/** One shop reads as its own name; a group found through one brand word ("grab") reads as that word. */
function shopLabels(shops: ShopIndex, brand: string | null): string[] {
  if (shops.length === 0) return [];
  if (shops.length === 1) return [displayName(shops[0])];
  if (brand) return [brand.charAt(0).toUpperCase() + brand.slice(1)];
  const brands = new Set(shops.map((s) => s.brand));
  const first = [...brands][0];
  if (brands.size === 1 && first) return [first.charAt(0).toUpperCase() + first.slice(1)];
  return shops.map(displayName).slice(0, 3);
}

function naturalList(list: string[]): string {
  if (list.length <= 1) return list[0] ?? "";
  return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}
