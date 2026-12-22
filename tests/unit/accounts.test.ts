import { describe, expect, it } from "vitest";
import { accountFromLabel, accountsOf, buildAccountCards, rowInAccount } from "@/lib/accounts";
import type { ExpenseRow } from "@/lib/stats";

const NOW = Date.parse("2026-12-15T06:00:00Z"); // 14:00 in Kuala Lumpur
const TZ = "Asia/Kuala_Lumpur";
const iso = (daysAgo: number) => new Date(NOW - daysAgo * 86_400_000).toISOString();
let n = 0;
const row = (over: Partial<ExpenseRow> & { daysAgo?: number }): ExpenseRow => {
  const { daysAgo = 0, ...rest } = over;
  return { id: `r${++n}`, amount: "10.00", currency: "MYR", merchant: "Test Shop", category: "Other", payment_method: null, source: "test", transaction_date: iso(daysAgo), entry_type: "expense", from_account: null, to_account: null, ...rest };
};

describe("accountFromLabel", () => {
  it("knows banks and wallets, even when written differently", () => {
    expect(accountFromLabel("Maybank card")?.id).toBe("maybank");
    expect(accountFromLabel("MAE")?.id).toBe("maybank");
    expect(accountFromLabel("Touch 'n Go eWallet")?.kind).toBe("wallet");
    expect(accountFromLabel("GrabPay")?.name).toBe("GrabPay");
  });
  it("does not treat a payment method as an account", () => {
    expect(accountFromLabel("Card")).toBeNull();
    expect(accountFromLabel("Apple Pay")).toBeNull();
    expect(accountFromLabel("DuitNow QR")).toBeNull();
    expect(accountFromLabel("")).toBeNull();
    expect(accountFromLabel(null)).toBeNull();
  });
  it("keeps an unknown typed account as its own account", () => {
    expect(accountFromLabel("Mum's joint account")).toMatchObject({ kind: "account", name: "Mum's joint account" });
  });
});

describe("accountsOf and rowInAccount", () => {
  it("spending leaves its funding account, money received lands in one, top-ups move between two", () => {
    expect(accountsOf(row({ from_account: "CIMB" })).from?.id).toBe("cimb");
    expect(accountsOf(row({ payment_method: "Card" })).from).toBeNull();
    expect(accountsOf(row({ entry_type: "income", to_account: "Maybank" })).to?.id).toBe("maybank");
    const t = accountsOf(row({ entry_type: "topup", from_account: "Maybank", to_account: "Touch 'n Go eWallet" }));
    expect([t.from?.id, t.to?.id]).toEqual(["maybank", "tng"]);
  });
  it("matches rows to a card", () => {
    expect(rowInAccount(row({ from_account: "CIMB" }), "cimb")).toBe(true);
    expect(rowInAccount(row({ from_account: "CIMB" }), "maybank")).toBe(false);
    expect(rowInAccount(row({ payment_method: "Card" }), "other")).toBe(true);
    expect(rowInAccount(row({ entry_type: "income", to_account: "CIMB" }), "other")).toBe(false);
  });
});

describe("buildAccountCards", () => {
  const entries = [
    row({ amount: "100.00", from_account: "Maybank", daysAgo: 0 }),
    row({ amount: "50.00", from_account: "Maybank", daysAgo: 3 }),
    row({ amount: "30.00", from_account: "CIMB", daysAgo: 1 }),
    row({ amount: "20.00", payment_method: "Card", daysAgo: 2 }),
    row({ amount: "250.00", entry_type: "income", to_account: "Maybank", daysAgo: 4 }),
    row({ amount: "40.00", entry_type: "topup", from_account: "Maybank", to_account: "Touch 'n Go eWallet", daysAgo: 5 }),
    row({ amount: "99.00", currency: "USD", from_account: "Maybank", daysAgo: 0 }),
    row({ amount: "75.00", from_account: "Maybank", daysAgo: 30 }),
  ];
  const cards = buildAccountCards({ entries, currency: "MYR", timeZone: TZ, now: NOW });
  const by = (id: string) => cards.find((c) => c.id === id)!;

  it("adds up each account for this month and never mixes currencies", () => {
    expect(by("maybank")).toMatchObject({ spentCents: 15_000, receivedCents: 25_000, movedOutCents: 4_000 });
    expect(by("cimb").spentCents).toBe(3_000);
    expect(by("tng")).toMatchObject({ toppedUpCents: 4_000, spentCents: 0 });
    expect(by("other").spentCents).toBe(2_000);
  });

  it("works out each account's share of spending", () => {
    // 150 + 30 + 20 = 200 in total
    expect(by("maybank").sharePercent).toBe(75);
    expect(by("cimb").sharePercent).toBe(15);
  });

  it("puts the biggest account first and 'Other payments' last", () => {
    expect(cards[0].id).toBe("maybank");
    expect(cards.at(-1)?.id).toBe("other");
  });

  it("keeps 14 days of daily spending for the sparkline", () => {
    const m = by("maybank");
    expect(m.spark).toHaveLength(14);
    expect(m.spark[13]).toBe(10_000); // today
    expect(m.spark[10]).toBe(5_000); // three days ago
  });

  it("returns nothing for a currency with no activity", () => {
    expect(buildAccountCards({ entries, currency: "SGD", timeZone: TZ, now: NOW })).toEqual([]);
  });
});
