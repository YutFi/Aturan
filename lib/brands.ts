/**
 * Brand badges for the transaction list: Malaysian banks, e-wallets and common merchants.
 *
 * Each badge is a few letters on the brand's usual colour. These are NOT the official logos:
 * no logo files are copied or hotlinked, so nothing here needs a licence or a network call.
 * Pure and unit-tested.
 */
import { entryTypeOf, type ExpenseRow } from "@/lib/stats";

export type BrandKind = "bank" | "wallet" | "merchant";

export type Brand = {
  id: string;
  name: string;
  /** One to three characters shown on the badge. */
  short: string;
  /** Background colour, #rrggbb. */
  color: string;
  kind: BrandKind;
};

type BrandDef = Brand & { match: string };

/**
 * `match` is a regular expression run on the normalised name (lower case, letters and digits
 * separated by single spaces, apostrophes dropped). It must match whole words.
 * Order matters: the first match wins, so "boost bank" sits above "boost".
 */
const DEFS: BrandDef[] = [
  // Banks
  { id: "maybank", name: "Maybank", short: "M", color: "#fcc200", kind: "bank", match: "maybank(?:2u)?|mbb|m2u|mae" },
  { id: "cimb", name: "CIMB", short: "C", color: "#c8102e", kind: "bank", match: "cimb(?:clicks|bank)?|octo" },
  { id: "public-bank", name: "Public Bank", short: "PB", color: "#d6001c", kind: "bank", match: "public bank|publicbank|pbe|pb engage" },
  { id: "rhb", name: "RHB", short: "R", color: "#0069b4", kind: "bank", match: "rhb(?:now|bank)?" },
  { id: "hong-leong", name: "Hong Leong Bank", short: "HL", color: "#e30613", kind: "bank", match: "hong leong|hongleong|hlb|hlbb" },
  { id: "ambank", name: "AmBank", short: "Am", color: "#ed1c24", kind: "bank", match: "ambank|am bank|amonline" },
  { id: "bank-islam", name: "Bank Islam", short: "BI", color: "#c4007a", kind: "bank", match: "bank islam|bimb|go by bank islam" },
  { id: "bank-rakyat", name: "Bank Rakyat", short: "BR", color: "#004b8d", kind: "bank", match: "bank rakyat|bkrm|irakyat" },
  { id: "bsn", name: "BSN", short: "BSN", color: "#0a4ea2", kind: "bank", match: "bsn|bank simpanan nasional|mybsn" },
  { id: "alliance", name: "Alliance Bank", short: "AB", color: "#00488f", kind: "bank", match: "alliance bank|alliance online|allianceonline" },
  { id: "affin", name: "Affin Bank", short: "Af", color: "#003a70", kind: "bank", match: "affin(?:bank|always)?" },
  { id: "muamalat", name: "Bank Muamalat", short: "BM", color: "#5c2d91", kind: "bank", match: "muamalat" },
  { id: "agrobank", name: "Agrobank", short: "Ag", color: "#00843d", kind: "bank", match: "agrobank|agro bank" },
  { id: "mbsb", name: "MBSB Bank", short: "MB", color: "#00594f", kind: "bank", match: "mbsb" },
  { id: "ocbc", name: "OCBC", short: "O", color: "#e4002b", kind: "bank", match: "ocbc" },
  { id: "uob", name: "UOB", short: "U", color: "#005eb8", kind: "bank", match: "uob(?:tmrw)?" },
  { id: "hsbc", name: "HSBC", short: "H", color: "#db0011", kind: "bank", match: "hsbc" },
  { id: "standard-chartered", name: "Standard Chartered", short: "SC", color: "#0473ea", kind: "bank", match: "standard chartered|stanchart|scb" },
  { id: "gxbank", name: "GXBank", short: "GX", color: "#5b2be0", kind: "bank", match: "gx ?bank" },
  { id: "boost-bank", name: "Boost Bank", short: "BB", color: "#ee2e24", kind: "bank", match: "boost bank" },
  { id: "aeon-bank", name: "AEON Bank", short: "AB", color: "#8a1d7f", kind: "bank", match: "aeon bank" },

  // E-wallets
  { id: "tng", name: "Touch 'n Go eWallet", short: "TnG", color: "#005abb", kind: "wallet", match: "touch ?n ?go(?:ewallet)?|tng(?:ewallet|d)?" },
  { id: "boost", name: "Boost", short: "B", color: "#ee2e24", kind: "wallet", match: "boost" },
  { id: "bigpay", name: "BigPay", short: "BP", color: "#1d1d1b", kind: "wallet", match: "bigpay|big pay" },
  { id: "setel", name: "Setel", short: "S", color: "#00a19c", kind: "wallet", match: "setel" },
  { id: "mcash", name: "MCash", short: "MC", color: "#e2231a", kind: "wallet", match: "mcash" },

  // Shopping and food delivery
  { id: "shopee", name: "Shopee", short: "S", color: "#ee4d2d", kind: "merchant", match: "shopee(?:pay|food|mall)?|shp" },
  { id: "lazada", name: "Lazada", short: "L", color: "#0f146d", kind: "merchant", match: "lazada(?:pay)?|lzd" },
  { id: "tiktok-shop", name: "TikTok Shop", short: "TT", color: "#111111", kind: "merchant", match: "tiktok(?:shop)?|tik tok" },
  { id: "grab", name: "Grab", short: "G", color: "#00b14f", kind: "merchant", match: "grab(?:food|pay|car|mart|express|bike|taxi|rides?)?" },
  { id: "foodpanda", name: "foodpanda", short: "fp", color: "#d70f64", kind: "merchant", match: "food ?panda|pandamart|panda" },
  { id: "airasia", name: "AirAsia", short: "AA", color: "#e3000f", kind: "merchant", match: "air ?asia|airasia move" },

  // Food and coffee
  { id: "mcdonalds", name: "McDonald's", short: "M", color: "#da291c", kind: "merchant", match: "mc ?donalds?|mcd|mcdelivery" },
  { id: "kfc", name: "KFC", short: "KFC", color: "#a3080c", kind: "merchant", match: "kfc" },
  { id: "starbucks", name: "Starbucks", short: "SB", color: "#00704a", kind: "merchant", match: "starbucks?" },
  { id: "zus", name: "ZUS Coffee", short: "Z", color: "#0d3b66", kind: "merchant", match: "zus|zus coffee" },
  { id: "tealive", name: "Tealive", short: "T", color: "#5b2a86", kind: "merchant", match: "tealive" },
  { id: "mixue", name: "Mixue", short: "Mx", color: "#e60012", kind: "merchant", match: "mixue" },
  { id: "dominos", name: "Domino's", short: "D", color: "#006491", kind: "merchant", match: "dominos?" },
  { id: "pizza-hut", name: "Pizza Hut", short: "PH", color: "#c8102e", kind: "merchant", match: "pizza ?hut" },
  { id: "subway", name: "Subway", short: "Sw", color: "#008c15", kind: "merchant", match: "subway" },
  { id: "burger-king", name: "Burger King", short: "BK", color: "#d62300", kind: "merchant", match: "burger king" },
  { id: "marrybrown", name: "Marrybrown", short: "MB", color: "#e4002b", kind: "merchant", match: "marry ?brown" },
  { id: "texas-chicken", name: "Texas Chicken", short: "TC", color: "#c8102e", kind: "merchant", match: "texas chicken" },
  { id: "secret-recipe", name: "Secret Recipe", short: "SR", color: "#1a1a1a", kind: "merchant", match: "secret recipe" },
  { id: "oldtown", name: "OldTown White Coffee", short: "OT", color: "#5a3e1b", kind: "merchant", match: "old ?town" },
  { id: "sushi-king", name: "Sushi King", short: "SK", color: "#c8102e", kind: "merchant", match: "sushi king" },

  // Fuel
  { id: "petronas", name: "Petronas", short: "P", color: "#00a19c", kind: "merchant", match: "petronas" },
  { id: "shell", name: "Shell", short: "Sh", color: "#ffd500", kind: "merchant", match: "shell" },
  { id: "petron", name: "Petron", short: "Pt", color: "#0033a0", kind: "merchant", match: "petron" },
  { id: "caltex", name: "Caltex", short: "Cx", color: "#e2231a", kind: "merchant", match: "caltex" },
  { id: "bhpetrol", name: "BHPetrol", short: "BH", color: "#00843d", kind: "merchant", match: "bh ?petrol" },

  // Groceries and stores
  { id: "7-eleven", name: "7-Eleven", short: "7", color: "#008163", kind: "merchant", match: "7 ?eleven|seven eleven|7 11" },
  { id: "familymart", name: "FamilyMart", short: "FM", color: "#0071bc", kind: "merchant", match: "family ?mart" },
  { id: "mynews", name: "myNEWS", short: "mN", color: "#e30613", kind: "merchant", match: "my ?news" },
  { id: "99-speedmart", name: "99 Speedmart", short: "99", color: "#e30613", kind: "merchant", match: "99 ?speed ?mart" },
  { id: "lotuss", name: "Lotus's", short: "L", color: "#00857c", kind: "merchant", match: "lotuss?" },
  { id: "aeon", name: "AEON", short: "Ae", color: "#b6007a", kind: "merchant", match: "aeon(?:big|mall)?" },
  { id: "mydin", name: "Mydin", short: "My", color: "#e30613", kind: "merchant", match: "mydin" },
  { id: "jaya-grocer", name: "Jaya Grocer", short: "JG", color: "#00843d", kind: "merchant", match: "jaya grocer" },
  { id: "giant", name: "Giant", short: "Gi", color: "#e30613", kind: "merchant", match: "giant" },
  { id: "watsons", name: "Watsons", short: "W", color: "#009aa6", kind: "merchant", match: "watsons?" },
  { id: "guardian", name: "Guardian", short: "Gd", color: "#e4002b", kind: "merchant", match: "guardian" },
  { id: "uniqlo", name: "Uniqlo", short: "U", color: "#e60012", kind: "merchant", match: "uniqlo" },
  { id: "ikea", name: "IKEA", short: "IK", color: "#0058a3", kind: "merchant", match: "ikea" },
  { id: "mr-diy", name: "MR DIY", short: "DIY", color: "#e30613", kind: "merchant", match: "mr ?diy" },

  // Bills, subscriptions and transport
  { id: "tnb", name: "TNB", short: "TNB", color: "#e2231a", kind: "merchant", match: "tnb|mytnb|tenaga nasional" },
  { id: "air-selangor", name: "Air Selangor", short: "AS", color: "#0072bc", kind: "merchant", match: "air selangor|syabas" },
  { id: "indah-water", name: "Indah Water", short: "IW", color: "#0072bc", kind: "merchant", match: "indah water|iwk" },
  { id: "unifi", name: "Unifi", short: "u", color: "#ff6a00", kind: "merchant", match: "unifi|tm unifi|telekom malaysia" },
  { id: "celcomdigi", name: "CelcomDigi", short: "CD", color: "#1e3a8a", kind: "merchant", match: "celcom(?:digi)?|digi" },
  { id: "maxis", name: "Maxis", short: "Mx", color: "#00a650", kind: "merchant", match: "maxis|hotlink" },
  { id: "umobile", name: "U Mobile", short: "U", color: "#f37021", kind: "merchant", match: "u ?mobile" },
  { id: "astro", name: "Astro", short: "A", color: "#ec008c", kind: "merchant", match: "astro|sooka" },
  { id: "netflix", name: "Netflix", short: "N", color: "#e50914", kind: "merchant", match: "netflix" },
  { id: "spotify", name: "Spotify", short: "Sp", color: "#1db954", kind: "merchant", match: "spotify" },
  { id: "youtube", name: "YouTube", short: "YT", color: "#ff0000", kind: "merchant", match: "youtube" },
  { id: "apple", name: "Apple", short: "Ap", color: "#1d1d1f", kind: "merchant", match: "apple(?! pay)|apple com|itunes|icloud" },
  { id: "google", name: "Google", short: "Go", color: "#4285f4", kind: "merchant", match: "google(?! pay)" },
  { id: "plus", name: "PLUS", short: "+", color: "#003b8e", kind: "merchant", match: "plus highway|plus malaysia|plusmiles" },
  { id: "rapid-kl", name: "Rapid KL", short: "RKL", color: "#e30613", kind: "merchant", match: "rapid ?kl|prasarana|mrt|lrt" },
  { id: "ktm", name: "KTM", short: "KTM", color: "#003b8e", kind: "merchant", match: "ktm(?:b|komuter)?" },
];

const COMPILED = DEFS.map(({ match, ...brand }) => ({ brand, re: new RegExp(`(?:^| )(?:${match})(?= |$)`) }));

export const BRANDS: Brand[] = COMPILED.map((c) => c.brand);

/** Same patterns, but the brand must be the FIRST word(s) of the name. Used to merge variants of one shop. */
const AT_START = DEFS.map(({ match, ...brand }) => ({ brand, re: new RegExp(`^(?:${match})(?= |$)`), rest: new RegExp(`^(?:${match})(?: |$)`) }));

/**
 * The brand a shop name starts with, and the words after it (already normalised).
 * Unlike `brandFromName` this ignores a brand word in the middle ("Demo Shell Cafe"), and banks.
 */
export function brandAtStart(name: string): { brand: Brand; rest: string } | null {
  const n = normalizeName(name);
  if (!n) return null;
  for (const c of AT_START) {
    if (c.brand.kind === "bank" || !c.re.test(n)) continue;
    return { brand: c.brand, rest: n.replace(c.rest, "").trim() };
  }
  return null;
}

/** "GRAB*FOOD-KL", "Lotus's" and "Touch 'n Go" become "grab food kl", "lotuss" and "touch n go". */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** The brand named in a piece of text, or null. Also catches names split oddly, e.g. "MC DONALDS". */
export function brandFromName(name: string | null | undefined): Brand | null {
  if (!name) return null;
  const n = normalizeName(name);
  if (!n) return null;
  for (const c of COMPILED) if (c.re.test(n)) return c.brand;
  // Names are sometimes split oddly, e.g. "MC DONALDS" or "7 - ELEVEN". The whole squashed text must match.
  const squashed = n.replace(/ /g, "");
  if (squashed !== n) for (const c of COMPILED) if (c.re.test(squashed)) return c.brand;
  return null;
}

/**
 * Which brand to show for a transaction row.
 * - Spending: the merchant (Shopee, Grab, Petronas...). The bank is already in the subtitle,
 *   and a category icon says more than the bank when the shop is unknown.
 * - Money received: who or which bank sent it, else the bank it landed in.
 * - Top-up: the wallet that was topped up, else the bank it came from.
 */
export function brandForRow(row: Pick<ExpenseRow, "merchant" | "entry_type" | "from_account" | "to_account" | "payment_method">): Brand | null {
  const type = entryTypeOf(row);
  const candidates =
    type === "expense"
      ? [row.merchant]
      : type === "income"
        ? [row.merchant, row.from_account, row.to_account]
        : [row.merchant, row.to_account, row.payment_method, row.from_account];
  for (const c of candidates) {
    const brand = brandFromName(c);
    if (brand) return brand;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Colour: pick dark or light letters, whichever reads better on the brand colour
// ---------------------------------------------------------------------------

export const INK_DARK = "#1b1530";
export const INK_LIGHT = "#ffffff";

function luminance(hex: string): number {
  const v = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(v.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

/** White letters unless they would be hard to read; then dark letters. */
export function inkFor(color: string): string {
  return contrastRatio(color, INK_LIGHT) >= 3 ? INK_LIGHT : INK_DARK;
}
