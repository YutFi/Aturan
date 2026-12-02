import { describe, expect, it } from "vitest";
import { normaliseMerchant, parseTransaction, zonedTimeToIso } from "@/lib/parser";
import { FIXTURES } from "../fixtures/messages";

describe("fixtures", () => {
  for (const f of FIXTURES) {
    it(`${f.id}: ${f.label}`, () => {
      const r = parseTransaction(f.text, { source: f.source });
      expect(r.kind).toBe(f.expect.kind);
      for (const key of ["amount", "currency", "merchant", "paymentMethod", "category", "confidence", "canAutoSave", "entryType", "fromAccount", "toAccount"] as const) {
        if (key in f.expect) expect(r[key], key).toEqual(f.expect[key]);
      }
    });
  }
});

describe("amount extraction", () => {
  const amount = (text: string) => parseTransaction(text).amount;
  it("handles plain, grouped and spaced thousands", () => {
    expect(amount("RM14.90 spent at X Cafe")).toBe("14.90");
    expect(amount("RM1,250.00 spent at X Cafe")).toBe("1250.00");
    expect(amount("RM1250.00 spent at X Cafe")).toBe("1250.00");
    expect(amount("RM 1 250.00 spent at X Cafe")).toBe("1250.00");
  });
  it("accepts whole numbers", () => {
    expect(amount("RM25 spent at X Cafe")).toBe("25.00");
  });
  it("accepts the currency after the number", () => {
    expect(amount("Paid 45.50 MYR to X Cafe")).toBe("45.50");
  });
  it("does not take card numbers, reference numbers or dates as the amount", () => {
    expect(amount("Card ending 1234 used on 02/12/2026 13:45, Ref 20261202001")).toBeNull();
    const r = parseTransaction("RM9.90 spent at X Cafe card 4111 1111 1111 1111 ref 123456789");
    expect(r.amount).toBe("9.90");
  });
  it("ignores balances and picks the spend", () => {
    const r = parseTransaction("RM25.90 spent at X Cafe. Available balance RM1,000.00");
    expect(r.amount).toBe("25.90");
    expect(r.warnings.join(" ")).toMatch(/balance/i);
    const r2 = parseTransaction("Bal RM500.00. You paid RM12.00 to X Cafe.");
    expect(r2.amount).toBe("12.00");
  });
  it("flags more than one possible amount and refuses to auto-save", () => {
    const r = parseTransaction("RM10.00 spent at A Cafe and RM20.00 spent at B Cafe");
    expect(r.confidence).toBe("low");
    expect(r.canAutoSave).toBe(false);
  });
  it("never invents an amount", () => {
    expect(parseTransaction("You spent money at McDonald's").amount).toBeNull();
    expect(parseTransaction("").amount).toBeNull();
  });
});

describe("currency detection", () => {
  const cur = (t: string, source?: string) => parseTransaction(t, { source }).currency;
  it("maps symbols and codes", () => {
    expect(cur("RM5.00 spent at X Cafe")).toBe("MYR");
    expect(cur("MYR 5.00 spent at X Cafe")).toBe("MYR");
    expect(cur("S$5.00 spent at X Cafe")).toBe("SGD");
    expect(cur("SGD 5.00 spent at X Cafe")).toBe("SGD");
    expect(cur("USD 5.00 spent at X Cafe")).toBe("USD");
    expect(cur("Rp 5.000 paid to X Cafe")).toBe("IDR");
    expect(cur("IDR 5000 paid to X Cafe")).toBe("IDR");
  });
  it("reads Indonesian thousands separators", () => {
    expect(parseTransaction("Rp 1.250.000 paid to Toko Test").amount).toBe("1250000.00");
  });
  it("treats a bare $ as ambiguous", () => {
    const r = parseTransaction("You spent $15.00 at Test Shop.");
    expect(r.currency).toBeNull();
    expect(r.canAutoSave).toBe(false);
    expect(r.warnings.join(" ")).toMatch(/currency/i);
  });
  it("resolves $ only from clear context", () => {
    expect(cur("You spent $15.00 at Test Shop.", "DBS Notification")).toBe("SGD");
    expect(cur("You spent $15.00 at Test Shop in USD.")).toBe("USD");
  });
});

describe("merchant extraction", () => {
  const merchant = (t: string) => parseTransaction(t).merchant;
  it("recognises each lead phrase", () => {
    expect(merchant("RM5.00 paid to Kedai Test.")).toBe("Kedai Test");
    expect(merchant("Payment to Kedai Test of RM5.00")).toBe("Kedai Test");
    expect(merchant("RM5.00 spent at Kedai Test")).toBe("Kedai Test");
    expect(merchant("Purchase at Kedai Test RM5.00")).toBe("Kedai Test");
    expect(merchant("Transaction at Kedai Test for RM5.00")).toBe("Kedai Test");
    expect(merchant("Transfer to Kedai Test RM5.00")).toBe("Kedai Test");
    expect(merchant("RM5.00 sent to Kedai Test")).toBe("Kedai Test");
    expect(merchant("DuitNow payment to Kedai Test RM5.00")).toBe("Kedai Test");
  });
  it("stops at separators and unrelated fields", () => {
    expect(merchant("RM5.00 spent at Kedai Test using card ending 1234")).toBe("Kedai Test");
    expect(merchant("RM5.00 spent at Kedai Test on 02/12/2026")).toBe("Kedai Test");
    expect(merchant("RM5.00 spent at Kedai Test, Bal RM10.00")).toBe("Kedai Test");
    expect(merchant("RM5.00 spent at Kedai Test. Thank you!")).toBe("Kedai Test");
    expect(merchant("RM5.00 spent at Kedai Test Ref 12345")).toBe("Kedai Test");
  });
  it("keeps 'of' inside a merchant name but stops before 'of RM5.00'", () => {
    expect(merchant("RM5.00 spent at House of Coffee using card")).toBe("House of Coffee");
    expect(merchant("Payment to Bank of Test of RM5.00")).toBe("Bank of Test");
  });
  it("returns Unknown Merchant instead of guessing", () => {
    const r = parseTransaction("RM5.00 debited from your account");
    expect(r.merchant).toBe("Unknown Merchant");
    expect(r.merchantFound).toBe(false);
    expect(r.warnings.join(" ")).toMatch(/merchant/i);
  });
  it("does not treat a time or reference as a merchant", () => {
    expect(parseTransaction("RM5.00 debited at 13:45 on 02/12/2026").merchant).toBe("Unknown Merchant");
    expect(parseTransaction("RM5.00 paid to 12345678").merchant).toBe("Unknown Merchant");
  });
});

describe("payment method detection", () => {
  const pm = (t: string, source?: string) => parseTransaction(t, { source }).paymentMethod;
  it("detects each supported method", () => {
    expect(pm("RM5 paid to X via DuitNow QR")).toBe("DuitNow QR");
    expect(pm("S$5 PayNow transfer to X")).toBe("PayNow");
    expect(pm("RM5 spent at X using Apple Pay")).toBe("Apple Pay");
    expect(pm("RM5 auto-debit to X")).toBe("Auto-Debit");
    expect(pm("RM5 paid to X using GrabPay")).toBe("GrabPay");
    expect(pm("RM5 paid to X via Touch 'n Go eWallet")).toBe("Touch 'n Go eWallet");
    expect(pm("RM5 spent at X with card ending 1234")).toBe("Card");
    expect(pm("RM5 transfer to X successful")).toBe("Bank Transfer");
  });
  it("returns null when nothing is stated", () => {
    expect(pm("RM5 spent at X")).toBeNull();
  });
});

describe("category detection", () => {
  const cat = (merchant: string) => parseTransaction(`RM5.00 spent at ${merchant}`).category;
  it("categorises known merchants", () => {
    expect(cat("McDonald's")).toBe("Food & Drink");
    expect(cat("Starbucks")).toBe("Food & Drink");
    expect(cat("Foodpanda")).toBe("Food & Drink");
    expect(cat("Grab")).toBe("Transport");
    expect(cat("Uber")).toBe("Transport");
    expect(cat("Petronas")).toBe("Fuel");
    expect(cat("Lotus's")).toBe("Groceries");
    expect(cat("AEON Big")).toBe("Groceries");
    expect(cat("Jaya Grocer")).toBe("Groceries");
    expect(cat("NSK")).toBe("Groceries");
    expect(cat("TNB")).toBe("Bills & Utilities");
    expect(cat("Unifi")).toBe("Bills & Utilities");
    expect(cat("Maxis")).toBe("Bills & Utilities");
    expect(cat("Celcom")).toBe("Bills & Utilities");
    expect(cat("Shopee")).toBe("Shopping");
    expect(cat("Lazada")).toBe("Shopping");
    expect(cat("IKEA")).toBe("Shopping");
    expect(cat("Netflix")).toBe("Entertainment");
    expect(cat("Spotify")).toBe("Entertainment");
    expect(cat("GSC Cinema")).toBe("Entertainment");
    expect(cat("Steam")).toBe("Entertainment");
  });
  it("recognises Malaysian everyday merchants (synthetic messages)", () => {
    expect(cat("Setel")).toBe("Fuel");
    expect(cat("Shell Seksyen 7")).toBe("Fuel");
    expect(cat("Petron Kajang")).toBe("Fuel");
    expect(cat("PLUS Highway toll")).toBe("Tolls & Parking");
    expect(cat("MBPJ parking")).toBe("Tolls & Parking");
    expect(cat("JomPARKING")).toBe("Tolls & Parking");
    expect(cat("GrabMart")).toBe("Groceries");
    expect(cat("pandamart")).toBe("Groceries");
    expect(cat("foodpanda")).toBe("Food & Drink");
    expect(cat("GrabCar")).toBe("Transport");
    expect(cat("Disney Plus")).toBe("Entertainment");
  });
  it("reads Setel, Touch 'n Go and foodpanda style messages", () => {
    const setel = parseTransaction("Your Setel payment of RM60.00 at PETRONAS Seksyen 7 is successful.", { source: "Setel" });
    expect(setel).toMatchObject({ kind: "transaction", amount: "60.00", currency: "MYR", category: "Fuel", paymentMethod: "Setel" });
    const toll = parseTransaction("Touch 'n Go eWallet: You paid RM3.40 at PLUS Highway toll.");
    expect(toll).toMatchObject({ kind: "transaction", amount: "3.40", category: "Tolls & Parking", paymentMethod: "Touch 'n Go eWallet" });
    const topup = parseTransaction("Touch 'n Go eWallet: You have topped up RM50.00 into your wallet.");
    expect(topup).toMatchObject({ kind: "topup", entryType: "topup", toAccount: "Touch 'n Go eWallet", canAutoSave: true });
    const food = parseTransaction("foodpanda: You paid RM25.90 for your order from KFC Bangi.");
    expect(food).toMatchObject({ kind: "transaction", amount: "25.90", category: "Food & Drink" });
  });
  it("keeps GrabFood out of Transport", () => {
    expect(cat("GrabFood")).toBe("Food & Drink");
  });
  it("falls back to Other", () => {
    expect(cat("Zzz Unknown Vendor")).toBe("Other");
  });
});

describe("promotional filtering", () => {
  it("flags pure marketing", () => {
    for (const t of [
      "WIN a prize! Lucky draw this week.",
      "Get 20% off with this voucher. Claim now!",
      "Earn cashback and reward points on every purchase.",
    ]) {
      expect(parseTransaction(t).kind).toBe("promotional");
    }
  });
  it("does not reject a confirmed payment just because of a promo word", () => {
    const r = parseTransaction("RM45.00 spent at Starbucks. You earned bonus reward points and cashback!");
    expect(r.kind).toBe("transaction");
    expect(r.canAutoSave).toBe(true);
    expect(r.warnings.join(" ")).toMatch(/promotional/i);
  });
  it("does not treat a promo with an amount as a transaction", () => {
    const r = parseTransaction("Win a RM500 voucher! Claim now.");
    expect(r.kind).toBe("promotional");
    expect(r.canAutoSave).toBe(false);
  });
});

describe("non-expense and unclear messages", () => {
  it("keeps incoming money apart from spending", () => {
    const r = parseTransaction("RM100.00 received from Test Person.", { source: "Maybank Notification" });
    expect(r).toMatchObject({ kind: "income", entryType: "income", amount: "100.00", fromAccount: "Test Person", toAccount: "Maybank", canAutoSave: true });
  });
  it("does not treat a prepaid top-up (no wallet named) as a wallet top-up or as income", () => {
    const r = parseTransaction("RM10.00 top up to Maxis prepaid successful.");
    expect(r.entryType).toBe("expense");
    expect(r.category).toBe("Bills & Utilities");
  });
  it("reads a [Bank] label typed before the message as the source", () => {
    const r = parseTransaction("[CIMB] RM250.00 received from TEST PERSON.", { source: "iOS Shortcut" });
    expect(r).toMatchObject({ kind: "income", fromAccount: "TEST PERSON", toAccount: "CIMB" });
    const withSource = parseTransaction("[CIMB] RM5.00 spent at TEST CAFE.", { source: "Maybank Notification" });
    expect(withSource.fromAccount).toBe("Maybank");
  });
  it("records where spending came from and where it went", () => {
    const r = parseTransaction("RM12.50 spent at TEST CAFE using card ending 1234.", { source: "Maybank Notification" });
    expect(r).toMatchObject({ entryType: "expense", fromAccount: "Maybank", toAccount: "TEST CAFE" });
  });
  it("never auto-saves failed transactions", () => {
    expect(parseTransaction("Payment of RM10.00 to X failed.").canAutoSave).toBe(false);
  });
  it("does not auto-save without a clear debit wording", () => {
    const r = parseTransaction("RM10.00 at Test Cafe");
    expect(r.canAutoSave).toBe(false);
    expect(r.confidence).not.toBe("high");
  });
  it("handles empty and junk input", () => {
    expect(parseTransaction("").kind).toBe("unrecognised");
    expect(parseTransaction("   \n  ").canAutoSave).toBe(false);
    expect(parseTransaction("!!!???").canAutoSave).toBe(false);
  });
});

describe("dates", () => {
  it("reads a day-first date and time in the given zone", () => {
    const r = parseTransaction("RM5.00 spent at X Cafe on 02/12/2026 13:45", { timeZone: "Asia/Kuala_Lumpur" });
    expect(r.transactionDate).toBe("2026-12-02T05:45:00.000Z");
  });
  it("reads ISO and written-month dates", () => {
    expect(parseTransaction("RM5.00 spent at X Cafe on 2026-12-02 08:00").transactionDate).toBe("2026-12-02T00:00:00.000Z");
    expect(parseTransaction("RM5.00 spent at X Cafe on 02 Dec 2026 08:00").transactionDate).toBe("2026-12-02T00:00:00.000Z");
  });
  it("leaves the date null when none is written, and warns when time is missing", () => {
    expect(parseTransaction("RM5.00 spent at X Cafe").transactionDate).toBeNull();
    expect(parseTransaction("RM5.00 spent at X Cafe on 02/12/2026").warnings.join(" ")).toMatch(/no time/i);
  });
  it("rejects impossible dates", () => {
    expect(parseTransaction("RM5.00 spent at X Cafe on 31/02/2026").transactionDate).toBeNull();
    expect(zonedTimeToIso(2026, 13, 1, 0, 0, 0, "Asia/Kuala_Lumpur")).toBeNull();
  });
});

describe("confidence", () => {
  it("is high only when all essentials are present", () => {
    const r = parseTransaction("RM25.90 spent at McDonald's using card ending 1234");
    expect(r.confidence).toBe("high");
  });
  it("is medium when the merchant is missing", () => {
    expect(parseTransaction("RM30.00 was debited from your account").confidence).toBe("medium");
  });
  it("is low when the amount or currency is missing", () => {
    expect(parseTransaction("Spent at McDonald's").confidence).toBe("low");
    expect(parseTransaction("You spent $5.00 at Test Shop").confidence).toBe("low");
  });
});

describe("robustness", () => {
  it("handles long, hostile input quickly and safely", () => {
    const inputs = [
      "RM" + "1 ".repeat(1000),
      "paid " + "RM1 ".repeat(500) + "to",
      "1,".repeat(1000) + "RM5",
      "a".repeat(2000),
      "$".repeat(2000),
      "spent at " + "x ".repeat(1000),
      "\n".repeat(2000),
    ];
    for (const text of inputs) {
      const start = performance.now();
      const r = parseTransaction(text);
      expect(performance.now() - start).toBeLessThan(250);
      expect(r.canAutoSave === true || r.canAutoSave === false).toBe(true);
    }
  });
});

describe("normaliseMerchant", () => {
  it("matches the database's normalisation", () => {
    expect(normaliseMerchant("McDonald's  KLCC")).toBe("mcdonaldsklcc");
    expect(normaliseMerchant("Synthetic Cafe")).toBe("syntheticcafe");
  });
});
