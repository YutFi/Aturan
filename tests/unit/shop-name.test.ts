import { describe, expect, it } from "vitest";
import { cleanShopName, shopDisplay, shopKeyOf } from "@/lib/shop-name";
import { applyChanges, learnFromCorrection, merchantKeyOf, suggestCategory, type CategoryRule } from "@/lib/categoriser";
import { topMerchants, type ExpenseRow } from "@/lib/stats";
import { detectRecurring } from "@/lib/recurring";

// Synthetic shop names only.
describe("cleanShopName: known shops become one name", () => {
  it.each([
    ["GRAB*A-123", "Grab"], ["Grab Malaysia", "Grab"], ["GRABCAR 4471", "Grab"], ["GRAB*REF99887", "Grab"],
    ["GRAB*FOOD-KL", "GrabFood"], ["GrabFood 5532", "GrabFood"], ["GRABMART", "GrabMart"],
    ["MCDONALDS KLCC 0231", "McDonald's"], ["McDonald's Bangsar", "McDonald's"], ["MC DONALDS", "McDonald's"],
    ["SHOPEE MALAYSIA", "Shopee"], ["SHOPEE*ORDER88123", "Shopee"], ["PAYPAL *NETFLIX.COM", "Netflix"], ["Netflix.com 12345", "Netflix"],
    ["POS PURCHASE PETRONAS SS2 #12", "Petronas"], ["7-ELEVEN STORE 1234", "7-Eleven"], ["TNG EWALLET", "Touch 'n Go eWallet"],
    ["SQ *KFC PAVILION", "KFC"],
  ])("%s -> %s", (raw, name) => expect(cleanShopName(raw)).toBe(name));

  it("does not turn an ordinary shop that merely starts with a brand-like word into that brand", () => {
    expect(cleanShopName("Giant Noodle House")).toBe("Giant Noodle House");
    expect(cleanShopName("Boost Juice Bar")).toBe("Boost Juice Bar");
    expect(cleanShopName("Demo Shell Cafe")).toBe("Demo Shell Cafe");
    expect(cleanShopName("GIANT")).toBe("Giant");
  });
});

describe("cleanShopName: shops that are not in the list", () => {
  it("drops reference numbers, store codes and company tails", () => {
    expect(cleanShopName("DEMO NOODLE HOUSE SDN BHD")).toBe("Demo Noodle House");
    expect(cleanShopName("Demo Noodle House Outlet 12")).toBe("Demo Noodle House");
    expect(cleanShopName("Demo Noodle House #0045")).toBe("Demo Noodle House");
    expect(cleanShopName("Demo Noodle House TXN88123")).toBe("Demo Noodle House");
    expect(cleanShopName("DEMOSHOP*INV88123")).toBe("Demoshop");
    expect(cleanShopName("Sample Cafe Malaysia")).toBe("Sample Cafe");
    expect(cleanShopName("DEBIT CARD PURCHASE SAMPLE CAFE 4455")).toBe("Sample Cafe");
  });
  it("fixes ALL CAPS and all lower case but leaves mixed case alone", () => {
    expect(cleanShopName("DEMO NOODLE HOUSE")).toBe("Demo Noodle House");
    expect(cleanShopName("demo noodle house")).toBe("Demo Noodle House");
    expect(cleanShopName("Demo noodle HOUSE")).toBe("Demo noodle HOUSE");
    expect(cleanShopName("DEMO KOPITIAM KL")).toBe("Demo Kopitiam KL");
  });
  it("keeps short numbers that are part of a name", () => {
    expect(cleanShopName("Demo Cafe 99")).toBe("Demo Cafe 99");
    expect(cleanShopName("Kedai 88")).toBe("Kedai 88");
  });
  it("never returns an empty name and keeps the unknown placeholder", () => {
    expect(cleanShopName("#1234")).toBe("#1234");
    expect(cleanShopName("123456")).toBe("123456");
    expect(cleanShopName("   ")).toBe("");
    expect(cleanShopName("Unknown Merchant")).toBe("Unknown Merchant");
  });
});

describe("shopKeyOf and shopDisplay", () => {
  it("gives one key to every variant", () => {
    const keys = new Set(["GRAB*A-123", "Grab Malaysia", "grab", "GRAB CAR 22"].map(shopKeyOf));
    expect([...keys]).toEqual(["grab"]);
    expect(merchantKeyOf("GRAB*A-123")).toBe(merchantKeyOf("Grab Malaysia"));
  });
  it("shows the original text only when it differs from the clean name", () => {
    expect(shopDisplay("GRAB*A-123")).toEqual({ name: "Grab", original: "GRAB*A-123" });
    expect(shopDisplay("Demo Noodle House")).toEqual({ name: "Demo Noodle House", original: null });
  });
});

describe("categoriser uses the clean name", () => {
  const learn = (rules: CategoryRule[], merchant: string, category: CategoryRule["category"]) =>
    applyChanges(rules, learnFromCorrection(rules, merchant, category));
  it("one correction on a variant applies to every variant", () => {
    const rules = learn([], "GRAB*A-123", "Transport");
    expect(suggestCategory(rules, "Grab Malaysia")).toMatchObject({ category: "Transport", source: "merchant", key: "grab" });
    expect(suggestCategory(rules, "GRABCAR 9981")?.category).toBe("Transport");
  });
  it("GrabFood stays separate from Grab", () => {
    const rules = learn([], "GRAB*A-123", "Transport");
    expect(suggestCategory(rules, "GRAB*FOOD-KL")?.category).not.toBe("Transport");
  });
  it("still finds a rule saved under the old raw key", () => {
    const old: CategoryRule[] = [{ kind: "merchant", key: "demo noodle house", category: "Groceries", hits: 1 }];
    expect(suggestCategory(old, "Demo Noodle House")?.category).toBe("Groceries");
    const oldGrab: CategoryRule[] = [{ kind: "merchant", key: "grab a 123", category: "Transport", hits: 1 }];
    expect(suggestCategory(oldGrab, "GRAB*A-123")?.category).toBe("Transport");
  });
  it("a correction on a shop is found by a different branch of the same chain", () => {
    const rules = learn([], "McDonald's KLCC", "Food & Drink");
    expect(suggestCategory(rules, "MCDONALDS BANGSAR 0231")).toMatchObject({ category: "Food & Drink", source: "merchant" });
  });
});

const row = (id: string, merchant: string, amount: string, date = "2026-12-05T04:00:00.000Z"): ExpenseRow => ({
  id, amount, currency: "MYR", merchant, category: "Other", payment_method: null, source: "test", transaction_date: date, entry_type: "expense",
});

describe("lists and totals count variants as one shop", () => {
  it("top merchants adds Grab variants together", () => {
    const top = topMerchants([row("1", "GRAB*A-123", "10.00"), row("2", "Grab Malaysia", "15.50"), row("3", "Demo Cafe", "20.00")]);
    expect(top.map((s) => [s.label, s.cents])).toEqual([["Grab", 2550], ["Demo Cafe", 2000]]);
  });
  it("recurring detection sees a bill whose reference number changes each month", () => {
    const rows = [row("1", "NETFLIX.COM 4411", "55.00", "2026-10-05T04:00:00.000Z"), row("2", "Netflix.com 7782", "55.00", "2026-11-05T04:00:00.000Z"), row("3", "PAYPAL *NETFLIX.COM", "55.00", "2026-12-05T04:00:00.000Z")];
    const found = detectRecurring(rows, "Asia/Kuala_Lumpur", "2026-12-20");
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ name: "Netflix", matchKey: "netflix", count: 3 });
  });
});
