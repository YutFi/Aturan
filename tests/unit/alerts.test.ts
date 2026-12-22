import { describe, expect, it } from "vitest";
import { buildAlerts, findBillPriceRises, findDoubleCharges, findOddPayments } from "@/lib/alerts";
import type { BillRow } from "@/lib/recurring";
import type { ExpenseRow } from "@/lib/stats";

// Synthetic data only. "Now" is noon in Kuala Lumpur on 22 Dec 2026.
const TZ = "Asia/Kuala_Lumpur";
const NOW = Date.parse("2026-12-22T04:00:00Z");
const TODAY = "2026-12-22";
let n = 0;
function pay(merchant: string, amount: string, at: string, extra: Partial<ExpenseRow> = {}): ExpenseRow {
  return { id: `p${n++}`, amount, currency: "MYR", merchant, category: "Food & Drink", payment_method: "Card", source: "Test", transaction_date: at, ...extra };
}
function bill(partial: Partial<BillRow> = {}): BillRow {
  return { id: "b1", name: "Demo Fibre", match_key: "demo fibre", amount: "129.00", currency: "MYR", category: "Bills & Utilities", frequency: "monthly", next_due: "2027-01-05", remind_days: 3, status: "active", ...partial };
}
/** Three ordinary visits to a noodle shop in the past two months. */
const plain = (s: string) => s.replace(/\u00a0/g, " ").replace(/RM /g, "RM");
const usual = () => [
  pay("Demo Noodle House", "20.00", "2026-10-03T05:00:00Z"),
  pay("DEMO NOODLE HOUSE*", "24.00", "2026-11-04T05:00:00Z"),
  pay("Demo Noodle House", "22.00", "2026-12-01T05:00:00Z"),
];

describe("odd one out", () => {
  it("flags a recent payment far above the shop's usual amount", () => {
    const out = findOddPayments([...usual(), pay("Demo Noodle House", "88.00", "2026-12-21T05:00:00Z")], TZ, NOW);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ kind: "odd-payment", title: "Bigger than usual at Demo Noodle House" });
    expect(plain(out[0].text)).toContain("RM88.00");
    expect(plain(out[0].text)).toContain("RM22.00");
    expect(plain(out[0].text)).toContain("21 Dec");
    expect(plain(out[0].text)).toContain("4 times");
  });

  it("stays quiet for a normal bump, a small amount, or too little history", () => {
    expect(findOddPayments([...usual(), pay("Demo Noodle House", "40.00", "2026-12-21T05:00:00Z")], TZ, NOW)).toEqual([]);
    const cheap = [pay("Demo Kopi", "3.00", "2026-10-03T05:00:00Z"), pay("Demo Kopi", "3.00", "2026-11-03T05:00:00Z"), pay("Demo Kopi", "3.00", "2026-12-03T05:00:00Z"), pay("Demo Kopi", "12.00", "2026-12-21T05:00:00Z")];
    expect(findOddPayments(cheap, TZ, NOW)).toEqual([]);
    const young = [usual()[0], usual()[1], pay("Demo Noodle House", "120.00", "2026-12-21T05:00:00Z")];
    expect(findOddPayments(young, TZ, NOW)).toEqual([]);
  });

  it("only looks at the last week, and never at unknown shops, money received or other currencies", () => {
    expect(findOddPayments([...usual(), pay("Demo Noodle House", "88.00", "2026-12-10T05:00:00Z")], TZ, NOW)).toEqual([]);
    const unknown = ["10.00", "11.00", "12.00", "90.00"].map((a, i) => pay("Unknown Merchant", a, `2026-12-0${i + 1}T05:00:00Z`));
    expect(findOddPayments(unknown, TZ, NOW)).toEqual([]);
    const income = [...usual(), pay("Demo Noodle House", "88.00", "2026-12-21T05:00:00Z", { entry_type: "income" })];
    expect(findOddPayments(income, TZ, NOW)).toEqual([]);
    const other = [...usual(), pay("Demo Noodle House", "88.00", "2026-12-21T05:00:00Z", { currency: "SGD" })];
    expect(findOddPayments(other, TZ, NOW)).toEqual([]);
  });

  it("treats spelling and case of a shop name the same", () => {
    const rows = [...usual(), pay("demo  noodle house", "90.00", "2026-12-21T05:00:00Z")];
    expect(findOddPayments(rows, TZ, NOW)).toHaveLength(1);
  });
});

describe("possible double charge", () => {
  it("flags the same amount at the same shop minutes apart", () => {
    const rows = [pay("Demo Cafe", "12.50", "2026-12-21T05:00:00Z"), pay("DEMO CAFE", "12.50", "2026-12-21T05:20:00Z")];
    const out = findDoubleCharges(rows, TZ, NOW);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ kind: "double-charge", title: "Possible double charge" });
    expect(plain(out[0].text)).toContain("RM12.50");
    expect(plain(out[0].text)).toContain("20 minutes apart");
  });

  it("ignores different amounts, far apart payments, tiny amounts and old pairs", () => {
    expect(findDoubleCharges([pay("Demo Cafe", "12.50", "2026-12-21T05:00:00Z"), pay("Demo Cafe", "12.60", "2026-12-21T05:10:00Z")], TZ, NOW)).toEqual([]);
    expect(findDoubleCharges([pay("Demo Cafe", "12.50", "2026-12-21T01:00:00Z"), pay("Demo Cafe", "12.50", "2026-12-21T05:00:00Z")], TZ, NOW)).toEqual([]);
    expect(findDoubleCharges([pay("Demo Cafe", "0.50", "2026-12-21T05:00:00Z"), pay("Demo Cafe", "0.50", "2026-12-21T05:01:00Z")], TZ, NOW)).toEqual([]);
    expect(findDoubleCharges([pay("Demo Cafe", "12.50", "2026-12-01T05:00:00Z"), pay("Demo Cafe", "12.50", "2026-12-01T05:05:00Z")], TZ, NOW)).toEqual([]);
    expect(findDoubleCharges([pay("Demo Cafe", "12.50", "2026-12-21T05:00:00Z"), pay("Demo Mall", "12.50", "2026-12-21T05:05:00Z")], TZ, NOW)).toEqual([]);
  });

  it("says 'at the same time' when both land on the same minute", () => {
    const rows = [pay("Demo Cafe", "9.00", "2026-12-21T05:00:00Z"), pay("Demo Cafe", "9.00", "2026-12-21T05:00:10Z")];
    expect(plain(findDoubleCharges(rows, TZ, NOW)[0].text)).toContain("at the same time");
  });
});

describe("bill price rise", () => {
  const history = (latest: string, on = "2026-12-05T02:00:00Z") => [
    pay("Demo Fibre", "129.00", "2026-10-05T02:00:00Z", { category: "Bills & Utilities" }),
    pay("Demo Fibre", "129.00", "2026-11-05T02:00:00Z", { category: "Bills & Utilities" }),
    pay("DEMO FIBRE", latest, on, { category: "Bills & Utilities" }),
  ];

  it("tells you when the latest payment is higher than the amount on the bill", () => {
    const out = findBillPriceRises([bill()], history("139.00"), TZ, TODAY);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: "bill-price-up:b1", kind: "bill-price-up", title: "Demo Fibre went up", href: "/bills?edit=b1" });
    expect(plain(out[0].text)).toContain("RM139.00");
    expect(plain(out[0].text)).toContain("RM10.00");
    expect(plain(out[0].text)).toContain("RM129.00");
  });

  it("clears once the bill holds the new amount, and ignores same price, drops and tiny changes", () => {
    expect(findBillPriceRises([bill({ amount: "139.00" })], history("139.00"), TZ, TODAY)).toEqual([]);
    expect(findBillPriceRises([bill()], history("129.00"), TZ, TODAY)).toEqual([]);
    expect(findBillPriceRises([bill()], history("119.00"), TZ, TODAY)).toEqual([]);
    expect(findBillPriceRises([bill({ amount: "20.00" })], [pay("Demo Fibre", "20.40", "2026-12-05T02:00:00Z")], TZ, TODAY)).toEqual([]);
    expect(findBillPriceRises([bill({ amount: "500.00" })], [pay("Demo Fibre", "520.00", "2026-12-05T02:00:00Z")], TZ, TODAY)).toHaveLength(1);
  });

  it("only uses the latest payment, so an old rise followed by a normal payment stays quiet", () => {
    const rows = [...history("139.00", "2026-12-05T02:00:00Z"), pay("Demo Fibre", "129.00", "2026-12-20T02:00:00Z")];
    expect(findBillPriceRises([bill()], rows, TZ, TODAY)).toEqual([]);
  });

  it("ignores stale payments, unrelated big purchases, dismissed bills and other currencies", () => {
    expect(findBillPriceRises([bill()], history("139.00", "2026-09-05T02:00:00Z").slice(2), TZ, TODAY)).toEqual([]);
    expect(findBillPriceRises([bill()], [pay("Demo Fibre", "800.00", "2026-12-05T02:00:00Z")], TZ, TODAY)).toEqual([]);
    expect(findBillPriceRises([bill({ status: "dismissed" })], history("139.00"), TZ, TODAY)).toEqual([]);
    expect(findBillPriceRises([bill({ match_key: null })], history("139.00"), TZ, TODAY)).toEqual([]);
    expect(findBillPriceRises([bill({ currency: "SGD" })], history("139.00"), TZ, TODAY)).toEqual([]);
  });

  it("waits longer before calling a yearly bill stale", () => {
    const rows = [pay("Demo Insure", "300.00", "2026-03-01T02:00:00Z")];
    const yearly = bill({ id: "b2", name: "Demo Insure", match_key: "demo insure", amount: "280.00", frequency: "yearly" });
    expect(findBillPriceRises([yearly], rows, TZ, TODAY)).toHaveLength(1);
    expect(findBillPriceRises([{ ...yearly, frequency: "monthly" }], rows, TZ, TODAY)).toEqual([]);
  });
});

describe("all alerts together", () => {
  it("lists newest first and never reports one payment twice", () => {
    const rows = [
      ...usual(),
      pay("Demo Noodle House", "88.00", "2026-12-21T05:00:00Z"),
      pay("Demo Cafe", "12.50", "2026-12-20T05:00:00Z"), pay("Demo Cafe", "12.50", "2026-12-20T05:05:00Z"),
      pay("Demo Fibre", "129.00", "2026-10-05T02:00:00Z"), pay("Demo Fibre", "129.00", "2026-11-05T02:00:00Z"), pay("Demo Fibre", "335.00", "2026-12-18T02:00:00Z"),
    ];
    const out = buildAlerts({ rows, bills: [bill({ amount: "129.00" })], timeZone: TZ, now: NOW });
    expect(out.map((a) => a.kind)).toEqual(["odd-payment", "double-charge", "bill-price-up"]);
    // The jump on Demo Fibre is a bill alert, not also an odd payment.
    expect(out.filter((a) => a.title.includes("Fibre"))).toHaveLength(1);
  });

  it("returns nothing for an ordinary month", () => {
    expect(buildAlerts({ rows: usual(), bills: [bill()], timeZone: TZ, now: NOW })).toEqual([]);
  });
});
