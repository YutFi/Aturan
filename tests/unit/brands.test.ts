import { describe, expect, it } from "vitest";
import { BRANDS, brandForRow, brandFromName, contrastRatio, inkFor, normalizeName } from "@/lib/brands";
import { BANKS } from "@/lib/autotrack";

// Synthetic merchant and account names only.
const id = (name: string | null) => brandFromName(name)?.id ?? null;

describe("normalizeName", () => {
  it("lowercases and splits on punctuation", () => {
    expect(normalizeName("GRAB*FOOD-KL")).toBe("grab food kl");
    expect(normalizeName("Touch 'n Go eWallet")).toBe("touch n go ewallet");
    expect(normalizeName("Lotus's Mutiara")).toBe("lotuss mutiara");
  });
});

describe("brandFromName", () => {
  it.each([
    ["Maybank", "maybank"], ["MAYBANK2U", "maybank"], ["MAE", "maybank"],
    ["RHB Bank", "rhb"], ["CIMB Clicks", "cimb"], ["Public Bank Berhad", "public-bank"],
    ["Hong Leong Bank", "hong-leong"], ["AmBank", "ambank"], ["Bank Islam", "bank-islam"],
    ["BSN", "bsn"], ["GXBank", "gxbank"], ["Boost Bank", "boost-bank"], ["AEON Bank", "aeon-bank"],
    ["Touch 'n Go eWallet", "tng"], ["TNG EWALLET", "tng"], ["TNGEWALLET", "tng"], ["Boost", "boost"],
    ["SHOPEE MALAYSIA", "shopee"], ["ShopeePay", "shopee"], ["Lazada", "lazada"],
    ["GrabFood", "grab"], ["GRAB*CAR", "grab"], ["GrabPay", "grab"], ["foodpanda", "foodpanda"], ["Food Panda MY", "foodpanda"],
    ["McDonald's Bangsar", "mcdonalds"], ["MC DONALDS", "mcdonalds"], ["KFC", "kfc"], ["Starbucks", "starbucks"], ["ZUS Coffee", "zus"],
    ["PETRONAS SS2", "petronas"], ["Petron Jalan Test", "petron"], ["Shell", "shell"], ["7-Eleven", "7-eleven"],
    ["99 Speedmart", "99-speedmart"], ["Lotus's", "lotuss"], ["AEON BIG", "aeon"], ["TNB", "tnb"], ["Netflix.com", "netflix"],
    ["Apple.com/bill", "apple"],
  ])("%s -> %s", (name, expected) => expect(id(name)).toBe(expected));

  it("does not match brand names hidden inside other words", () => {
    expect(id("Grabiella Test")).toBeNull();
    expect(id("Affinity Test Sdn Bhd")).toBeNull();
    expect(id("Seashell Cafe")).toBeNull();
    expect(id("Petronella Test")).toBeNull();
  });

  it("does not treat Apple Pay or Google Pay as the merchant", () => {
    expect(id("Apple Pay")).toBeNull();
    expect(id("Google Pay")).toBeNull();
  });

  it("returns null for unknown or empty names", () => {
    expect(id("Kedai Runcit Test")).toBeNull();
    expect(id("TEST PERSON")).toBeNull();
    expect(id("")).toBeNull();
    expect(id(null)).toBeNull();
    expect(id("***")).toBeNull();
  });
});

describe("brandForRow", () => {
  const base = { merchant: "Unknown Merchant", entry_type: "expense" as const, from_account: null, to_account: null, payment_method: null };

  it("spending uses the merchant, not the bank that paid", () => {
    expect(brandForRow({ ...base, merchant: "Shopee", from_account: "Maybank" })?.id).toBe("shopee");
    expect(brandForRow({ ...base, merchant: "Kedai Test", from_account: "Maybank", payment_method: "Card" })).toBeNull();
  });

  it("old rows without an entry type count as spending", () => {
    expect(brandForRow({ merchant: "GrabFood", payment_method: null })?.id).toBe("grab");
  });

  it("money received shows the sender's bank, else the bank it landed in", () => {
    expect(brandForRow({ ...base, entry_type: "income", merchant: "TEST PERSON", from_account: "RHB", to_account: "Maybank" })?.id).toBe("rhb");
    expect(brandForRow({ ...base, entry_type: "income", merchant: "TEST PERSON", from_account: "TEST PERSON", to_account: "Maybank" })?.id).toBe("maybank");
    expect(brandForRow({ ...base, entry_type: "income", merchant: "Shopee refund" })?.id).toBe("shopee");
  });

  it("top-ups show the wallet, else the funding bank", () => {
    expect(brandForRow({ ...base, entry_type: "topup", merchant: "Touch 'n Go eWallet", from_account: "Maybank" })?.id).toBe("tng");
    expect(brandForRow({ ...base, entry_type: "topup", merchant: "Wallet", payment_method: "Boost" })?.id).toBe("boost");
    expect(brandForRow({ ...base, entry_type: "topup", merchant: "Wallet", from_account: "CIMB" })?.id).toBe("cimb");
  });
});

describe("brand list", () => {
  it("has unique ids and short labels of one to three characters", () => {
    expect(new Set(BRANDS.map((b) => b.id)).size).toBe(BRANDS.length);
    for (const b of BRANDS) expect(b.short, b.id).toMatch(/^.{1,3}$/);
  });

  it("uses valid colours with readable letters", () => {
    for (const b of BRANDS) {
      expect(b.color, b.id).toMatch(/^#[0-9a-f]{6}$/i);
      expect(contrastRatio(b.color, inkFor(b.color)), b.id).toBeGreaterThanOrEqual(3);
    }
  });

  it("recognises every bank offered in the AutoTrack wizard", () => {
    for (const bank of BANKS.filter((b) => b.id !== "other")) expect(brandFromName(bank.name), bank.name).not.toBeNull();
  });
});

import { existsSync } from "node:fs";
import { BRAND_LOGOS } from "@/lib/brand-logos";

describe("brand logo files", () => {
  it("only lists logos that exist in public/brands", () => {
    for (const [id, file] of Object.entries(BRAND_LOGOS)) expect(existsSync(`public/brands/${file}`), id).toBe(true);
  });
});
