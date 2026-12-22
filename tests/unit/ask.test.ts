import { describe, expect, it } from "vitest";
import { answerQuestion, EXAMPLE_QUESTIONS, type AskReply } from "@/lib/ask";
import type { ExpenseRow } from "@/lib/stats";

// Synthetic data only. "Now" is Tuesday 22 December 2026, noon in Kuala Lumpur.
const TZ = "Asia/Kuala_Lumpur";
const NOW = Date.UTC(2026, 11, 22, 4, 0, 0);
const CTX = { now: NOW, timeZone: TZ, currency: "MYR" };

let n = 0;
function row(merchant: string, amount: string, category: string, y: number, m: number, d: number, entry_type: ExpenseRow["entry_type"] = "expense"): ExpenseRow {
  const iso = new Date(Date.UTC(y, m - 1, d, 4)).toISOString();
  return { id: `r${n++}`, amount, currency: "MYR", merchant, category, payment_method: "Card", source: "Test", transaction_date: iso, entry_type };
}

const DATA: ExpenseRow[] = [
  row("Grab Food", "25.50", "Food & Drink", 2026, 11, 3),
  row("Grab Car", "14.50", "Transport", 2026, 11, 10),
  row("GRAB*A-123", "10.00", "Transport", 2026, 11, 20),
  row("Grab Food", "30.00", "Food & Drink", 2026, 12, 2),
  row("Demo Noodle House", "12.00", "Food & Drink", 2026, 11, 5),
  row("Demo Noodle House", "13.00", "Food & Drink", 2026, 12, 21),
  row("Demo Petrol Station", "80.00", "Fuel", 2026, 12, 20),
  row("Demo Petrol Station", "70.00", "Fuel", 2026, 11, 28),
  row("Demo Mart", "200.00", "Groceries", 2026, 12, 22),
  row("Demo Mart", "150.00", "Groceries", 2025, 11, 15),
  row("Demo Mart", "90.00", "Groceries", 2026, 12, 14),
  row("Unknown Merchant", "5.00", "Other", 2026, 11, 9),
  row("Demo Employer", "3000.00", "Other", 2026, 12, 1, "income"),
  row("Demo Wallet Top-up", "50.00", "Other", 2026, 12, 3, "topup"),
];

const ask = (q: string): AskReply => {
  const r = answerQuestion(q, DATA, CTX);
  return r.kind === "answer" ? { ...r, text: r.text.replace(/\u00a0/g, " ") } : r;
};
const text = (q: string) => ask(q).text;

describe("ask your data: totals", () => {
  it("adds up a shop in a named month, grouping every shop that starts with that name", () => {
    expect(text("How much did I spend on Grab in November?")).toBe("You spent RM 50.00 on Grab in November, across 3 payments.");
  });

  it("matches a full shop name over its brand word", () => {
    expect(text("how much on grab food in november")).toBe("You spent RM 25.50 on GrabFood in November, across 1 payment.");
  });

  it("answers for a category and a relative month", () => {
    expect(text("How much on food last month?")).toBe("You spent RM 37.50 on Food & Drink last month, across 2 payments.");
    expect(text("how much did I spend on fuel this month")).toBe("You spent RM 80.00 on Fuel this month, across 1 payment.");
  });

  it("assumes this month when no period is given, and says so in the sentence", () => {
    expect(text("how much on demo mart")).toBe("You spent RM 290.00 on Demo Mart this month, across 2 payments.");
  });

  it("handles days, weeks, years and all time", () => {
    expect(text("how much did I spend today")).toBe("You spent RM 200.00 today, across 1 payment.");
    expect(text("how much on groceries last 30 days")).toBe("You spent RM 290.00 on Groceries in the last 30 days, across 2 payments.");
    expect(text("how much on groceries last year")).toBe("You spent RM 150.00 on Groceries last year, across 1 payment.");
    expect(text("how much on groceries in 2025")).toBe("You spent RM 150.00 on Groceries in 2025, across 1 payment.");
    expect(text("how much on groceries altogether")).toBe("You spent RM 440.00 on Groceries altogether, across 3 payments.");
    expect(text("how much did I spend this week")).toBe("You spent RM 213.00 this week, across 2 payments.");
  });

  it("reads a month named without a year as the latest one not in the future", () => {
    expect(text("how much on groceries in november")).toBe("I found no spending on Groceries in November.");
    expect(text("groceries november 2025")).toBe("You spent RM 150.00 on Groceries in November 2025, across 1 payment.");
  });

  it("only counts spending, not money received or top-ups", () => {
    expect(text("how much did I spend in december")).toBe("You spent RM 413.00 in December, across 5 payments.");
  });

  it("says plainly when nothing matches the period", () => {
    expect(text("how much on grab in october")).toBe("I found no spending on Grab in October.");
  });

  it("copes with punctuation, caps and apostrophes", () => {
    expect(text("HOW MUCH did I spend on GRAB, in Nov???")).toBe("You spent RM 50.00 on Grab in November, across 3 payments.");
  });

  it("does not read the verb 'may' as a month", () => {
    expect(text("how much on groceries may I ask this month")).toBe("You spent RM 290.00 on Groceries this month, across 2 payments.");
  });
});

describe("ask your data: counts, biggest, top, received", () => {
  it("counts payments", () => {
    expect(text("how many times did I go to Grab in november")).toBe("You paid Grab 3 times in November, RM 50.00 in total.");
    expect(text("how many payments for fuel this month")).toBe("You made 1 payment for Fuel this month, RM 80.00 in total.");
  });

  it("finds the biggest purchase", () => {
    expect(text("what was my biggest purchase this month")).toBe("Your biggest purchase this month was RM 200.00 at Demo Mart on Tue 22 Dec.");
    expect(text("largest expense on fuel in november")).toBe("Your biggest purchase on Fuel in November was RM 70.00 at Demo Petrol Station on Sat 28 Nov.");
  });

  it("finds the top category and the top shop", () => {
    expect(text("where did I spend the most this month")).toBe("Most of your money this month went to Groceries: RM 290.00, 70% of the RM 413.00 you spent.");
    expect(text("which shop did I spend the most at in november")).toBe("Your top shop in November was Demo Petrol Station: RM 70.00 across 1 payment.");
  });

  it("answers about money received, never counting top-ups", () => {
    expect(text("how much did I receive this month")).toBe("You received RM 3,000.00 this month, across 1 payment.");
    expect(text("how much income in november")).toBe("I found no money received in November.");
  });
});

describe("ask your data: not understood", () => {
  const unsureFor = (q: string) => {
    const r = ask(q);
    expect(r.kind).toBe("unsure");
    if (r.kind === "unsure") {
      expect(r.text).toBe("I can't answer that yet.");
      expect(r.examples).toEqual(EXAMPLE_QUESTIONS);
    }
    return r;
  };

  it("does not guess when it does not recognise a shop", () => {
    const r = unsureFor("how much on starbucks in november");
    expect(r.kind === "unsure" && r.note).toContain("starbucks");
  });

  it("refuses questions it cannot answer", () => {
    unsureFor("");
    unsureFor("???");
    unsureFor("tell me a joke");
    unsureFor("will I run out of money");
    unsureFor("is november more than october");
    unsureFor("how much in november and december");
    unsureFor("how much on groceries last 999 days");
  });

  it("never throws on odd input", () => {
    for (const q of ["a".repeat(5000), "💸💸💸", "how much on '; drop table expenses;--", "how much on \u0000"]) {
      expect(() => answerQuestion(q, DATA, CTX)).not.toThrow();
    }
  });

  it("works with no records at all", () => {
    expect(answerQuestion("how much did I spend this month", [], CTX)).toEqual({ kind: "answer", text: "I found no spending this month." });
    expect(answerQuestion("how much on grab", [], CTX).kind).toBe("unsure");
  });
});

describe("ask your data: shop names", () => {
  it("does not let a shop called Total or May swallow questions", () => {
    const rows = [row("Total", "10.00", "Other", 2026, 12, 5), row("May", "20.00", "Other", 2026, 12, 6), row("Demo Mart", "5.00", "Groceries", 2026, 12, 7)];
    const r = answerQuestion("what is my total spent this month", rows, CTX);
    expect(r).toEqual({ kind: "answer", text: "You spent RM 35.00 this month, across 3 payments." });
  });

  it("uses the cleaned shop name, so every spelling of a shop counts, and a brand word covers its sub-shops", () => {
    const rows = [
      row("GRABMART 4471", "20.00", "Groceries", 2026, 12, 5),
      row("Grab Malaysia", "10.00", "Transport", 2026, 12, 6),
      row("Grab Food", "5.00", "Food & Drink", 2026, 12, 7),
      row("POS DEBIT DEMO MART #123", "7.00", "Groceries", 2026, 12, 8),
    ];
    const say = (q: string) => { const r = answerQuestion(q, rows, CTX); return r.kind === "answer" ? r.text.replace(/\u00a0/g, " ") : r.kind; };
    expect(say("how much on grab this month")).toBe("You spent RM 35.00 on Grab this month, across 3 payments.");
    expect(say("how much on grab mart this month")).toBe("You spent RM 20.00 on GrabMart this month, across 1 payment.");
    expect(say("how much at demo mart this month")).toBe("You spent RM 7.00 on Demo Mart this month, across 1 payment.");
  });

  it("treats spelling variants of one shop as one shop", () => {
    const rows = [row("Demo Noodle House", "10.00", "Food & Drink", 2026, 12, 5), row("Demo Noodle House*", "10.00", "Food & Drink", 2026, 12, 6), row("DEMO NOODLE HOUSE", "5.00", "Food & Drink", 2026, 12, 7)];
    const r = answerQuestion("how much on demo noodle house", rows, CTX);
    expect(r.kind === "answer" && r.text.replace(/\u00a0/g, " ")).toBe("You spent RM 25.00 on Demo Noodle House this month, across 3 payments.");
  });
});
