import { describe, expect, it } from "vitest";
import {
  applyChanges, categoriseWithRules, cleanRules, isLearnable, keywordsOf, learnFromCorrection, merchantKeyOf,
  suggestCategory, visibleRules, MAX_HITS, type CategoryRule,
} from "@/lib/categoriser";
import { parseTransaction } from "@/lib/parser";

// Synthetic shop names only.
const learn = (rules: CategoryRule[], merchant: string, category: CategoryRule["category"]) =>
  applyChanges(rules, learnFromCorrection(rules, merchant, category));

describe("shop names and words", () => {
  it("treats spelling, case and symbols of one shop as the same key", () => {
    expect(merchantKeyOf("  DEMO Noodle-House* ")).toBe("demo noodle house");
    expect(merchantKeyOf("Demo Noodle House")).toBe(merchantKeyOf("demo  noodle   house"));
  });
  it("keeps useful words, brand first, and drops filler, numbers and short words", () => {
    expect(keywordsOf("Demo Noodle House Sdn Bhd 123")).toEqual(["demo", "noodle", "house"]);
    expect(keywordsOf("The KL JB 99")).toEqual([]);
    expect(keywordsOf("Demo Demo Demo")).toEqual(["demo"]);
  });
  it("does not learn from an unknown or empty merchant", () => {
    expect(isLearnable("Unknown Merchant")).toBe(false);
    expect(isLearnable(" ")).toBe(false);
    expect(isLearnable("A")).toBe(false);
    expect(learnFromCorrection([], "Unknown Merchant", "Shopping").upserts).toEqual([]);
    expect(suggestCategory([{ kind: "merchant", key: "unknown merchant", category: "Shopping", hits: 1 }], "Unknown Merchant")).toBeNull();
  });
});

describe("learning from one correction", () => {
  it("applies to the same shop straight away, however it is written", () => {
    const rules = learn([], "Demo Noodle House", "Groceries");
    expect(suggestCategory(rules, "DEMO NOODLE HOUSE*")).toEqual({ category: "Groceries", source: "merchant", key: "demo noodle house" });
    expect(categoriseWithRules(rules, "demo noodle house", "Food & Drink")).toBe("Groceries");
  });
  it("applies to another branch through the brand word", () => {
    const rules = learn([], "Demo Burger KLCC", "Entertainment");
    expect(suggestCategory(rules, "Demo Burger Bangsar")).toMatchObject({ category: "Entertainment", source: "keyword", key: "demo" });
  });
  it("does not spread through a non-brand word after a single correction", () => {
    const rules = learn([], "Demo Burger Bangsar", "Entertainment");
    expect(suggestCategory(rules, "Other Cafe Bangsar")).toBeNull();
    expect(suggestCategory(rules, "Sample Bangsar")).toBeNull();
  });
  it("spreads through a non-brand word after two corrections that agree", () => {
    let rules = learn([], "Alpha Roastery", "Groceries");
    rules = learn(rules, "Beta Roastery", "Groceries");
    expect(suggestCategory(rules, "Gamma Roastery")).toMatchObject({ category: "Groceries", source: "keyword", key: "roastery" });
  });
  it("falls back to the built-in category when nothing was learned", () => {
    const rules = learn([], "Demo Burger", "Entertainment");
    expect(categoriseWithRules(rules, "Totally Different", "Shopping")).toBe("Shopping");
  });
  it("leaves rules for other shops untouched", () => {
    const rules = learn(learn([], "Alpha Shop", "Shopping"), "Beta Cafe", "Food & Drink");
    expect(suggestCategory(rules, "Alpha Shop")?.category).toBe("Shopping");
    expect(suggestCategory(rules, "Beta Cafe")?.category).toBe("Food & Drink");
  });
});

describe("changing your mind", () => {
  it("lets the latest choice win for an exact shop", () => {
    let rules = learn([], "Demo Noodle House", "Groceries");
    rules = learn(rules, "Demo Noodle House", "Food & Drink");
    expect(suggestCategory(rules, "Demo Noodle House")?.category).toBe("Food & Drink");
  });
  it("lets one stray correction weaken, not erase, a word confirmed many times", () => {
    let rules: CategoryRule[] = [];
    for (let i = 0; i < 4; i++) rules = learn(rules, `Shop${i} Roastery`, "Groceries");
    const before = rules.find((r) => r.key === "roastery")!.hits;
    rules = learn(rules, "Newplace Roastery", "Food & Drink");
    const after = rules.find((r) => r.key === "roastery")!;
    expect(after.category).toBe("Groceries");
    expect(after.hits).toBe(before - 1);
    expect(suggestCategory(rules, "Another Roastery")?.category).toBe("Groceries");
  });
  it("flips a word once the new choice has outweighed the old", () => {
    let rules = learn(learn([], "Alpha Roastery", "Groceries"), "Beta Roastery", "Groceries"); // hits 2
    rules = learn(rules, "Gamma Roastery", "Food & Drink"); // 1
    rules = learn(rules, "Delta Roastery", "Food & Drink"); // flips
    expect(rules.find((r) => r.key === "roastery")).toMatchObject({ category: "Food & Drink", hits: 1 });
    expect(suggestCategory(rules, "Epsilon Roastery")).toBeNull(); // not strong enough yet
  });
  it("caps a score so old habits can always be changed", () => {
    let rules: CategoryRule[] = [];
    for (let i = 0; i < 30; i++) rules = learn(rules, "Demo Noodle House", "Groceries");
    expect(Math.max(...rules.map((r) => r.hits))).toBe(MAX_HITS);
  });
});

describe("words from different shops disagree", () => {
  it("picks the category with the stronger words", () => {
    const rules: CategoryRule[] = [
      { kind: "keyword", key: "demo", category: "Shopping", hits: 2 },
      { kind: "keyword", key: "noodle", category: "Food & Drink", hits: 4 },
    ];
    expect(suggestCategory(rules, "Demo Noodle")?.category).toBe("Food & Drink");
  });
  it("gives no opinion on an exact tie", () => {
    const rules: CategoryRule[] = [
      { kind: "keyword", key: "demo", category: "Shopping", hits: 2 },
      { kind: "keyword", key: "noodle", category: "Food & Drink", hits: 2 },
    ];
    expect(suggestCategory(rules, "Demo Noodle")).toBeNull();
  });
  it("lets an exact shop rule beat any word rule", () => {
    const rules: CategoryRule[] = [
      { kind: "merchant", key: "demo noodle", category: "Other", hits: 1 },
      { kind: "keyword", key: "noodle", category: "Food & Drink", hits: 9 },
    ];
    expect(suggestCategory(rules, "Demo Noodle")?.category).toBe("Other");
  });
});

describe("rules from the database", () => {
  it("drops malformed rows and clamps scores", () => {
    const out = cleanRules([
      { kind: "merchant", key: "ok shop", category: "Fuel", hits: 3 },
      { kind: "keyword", key: "big", category: "Fuel", hits: 999 },
      { kind: "merchant", key: "", category: "Fuel", hits: 1 },
      { kind: "other", key: "x", category: "Fuel", hits: 1 },
      { kind: "merchant", key: "bad cat", category: "Gambling", hits: 1 },
      { kind: "merchant", key: "zero", category: "Fuel", hits: 0 },
    ]);
    expect(out).toEqual([
      { kind: "merchant", key: "ok shop", category: "Fuel", hits: 3 },
      { kind: "keyword", key: "big", category: "Fuel", hits: MAX_HITS },
    ]);
  });
  it("shows shops and strong words, not weak words", () => {
    const shown = visibleRules([
      { kind: "keyword", key: "weak", category: "Fuel", hits: 1 },
      { kind: "keyword", key: "strong", category: "Fuel", hits: 2 },
      { kind: "merchant", key: "a shop", category: "Fuel", hits: 1 },
    ]);
    expect(shown.map((r) => r.key)).toEqual(["a shop", "strong"]);
  });
});

describe("with the real parser", () => {
  it("overrides the built-in category after a correction, and only for that shop", () => {
    const text = "RM18.00 spent at DEMO KOPI CORNER using card ending 1234";
    const built = parseTransaction(text, { source: "Maybank Notification", timeZone: "Asia/Kuala_Lumpur" });
    expect(built.category).toBe("Food & Drink"); // built-in word list knows "kopi"
    const rules = learn([], built.merchant, "Entertainment");
    expect(categoriseWithRules(rules, built.merchant, built.category)).toBe("Entertainment");
    const other = parseTransaction("RM9.00 spent at KOPI TIAM XYZ using card ending 1234", { source: "Maybank Notification", timeZone: "Asia/Kuala_Lumpur" });
    expect(categoriseWithRules(rules, other.merchant, other.category)).toBe(other.category);
  });
});
