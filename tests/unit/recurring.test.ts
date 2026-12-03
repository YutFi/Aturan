import { describe, expect, it } from "vitest";
import {
  addPeriod, billSchedule, billsOverview, daysBetween, detectRecurring, dueText, matchKeyOf, monthlyCents, reminderText, type BillRow,
} from "@/lib/recurring";
import type { ExpenseRow } from "@/lib/stats";

// Synthetic data only.
const TZ = "Asia/Kuala_Lumpur";
let n = 0;
/** Noon in Kuala Lumpur on a calendar day like "2026-11-05". */
function pay(merchant: string, amount: string, day: string, extra: Partial<ExpenseRow> = {}): ExpenseRow {
  return { id: `p${n++}`, amount, currency: "MYR", merchant, category: "Bills & Utilities", payment_method: "Auto-Debit", source: "Test", transaction_date: `${day}T04:00:00Z`, ...extra };
}
function bill(partial: Partial<BillRow> = {}): BillRow {
  return { id: "b1", name: "Demo Fibre", match_key: "demo fibre", amount: "129.00", currency: "MYR", category: "Bills & Utilities", frequency: "monthly", next_due: "2026-12-05", remind_days: 3, status: "active", ...partial };
}
const plain = (s: string) => s.replace(/ /g, " ");

describe("calendar helpers", () => {
  it("adds periods and keeps month ends sensible", () => {
    expect(addPeriod("2026-01-31", "monthly")).toBe("2026-02-28");
    expect(addPeriod("2026-12-15", "monthly")).toBe("2027-01-15");
    expect(addPeriod("2026-12-29", "weekly")).toBe("2027-01-05");
    expect(addPeriod("2028-02-29", "yearly")).toBe("2029-02-28");
    expect(daysBetween("2026-12-01", "2026-12-03")).toBe(2);
    expect(daysBetween("2026-12-03", "2026-12-01")).toBe(-2);
  });
  it("matches merchant names loosely", () => {
    expect(matchKeyOf("  NETFLIX.COM ")).toBe("netflix com");
    expect(matchKeyOf("Demo  Fibre*")).toBe("demo fibre");
  });
});

describe("finding repeating payments", () => {
  it("spots a monthly bill from two payments and predicts the next one", () => {
    const out = detectRecurring([pay("Demo Fibre", "129.00", "2026-10-05"), pay("DEMO FIBRE", "129.00", "2026-11-05")], TZ, "2026-12-01");
    expect(out).toEqual([expect.objectContaining({ matchKey: "demo fibre", name: "DEMO FIBRE", amountCents: 12900, frequency: "monthly", lastPaid: "2026-11-05", nextDue: "2026-12-05", count: 2 })]);
  });

  it("allows a utility bill to vary a little when there are three payments", () => {
    const rows = [pay("Demo Power", "88.10", "2026-09-20"), pay("Demo Power", "101.40", "2026-10-21"), pay("Demo Power", "95.00", "2026-11-19")];
    expect(detectRecurring(rows, TZ, "2026-12-01")[0]).toMatchObject({ frequency: "monthly", amountCents: 9500 });
  });

  it("spots a weekly payment only after three of them", () => {
    const two = [pay("Demo Gym", "15.00", "2026-11-17"), pay("Demo Gym", "15.00", "2026-11-24")];
    expect(detectRecurring(two, TZ, "2026-11-28")).toEqual([]);
    const three = [...two, pay("Demo Gym", "15.00", "2026-12-01")];
    expect(detectRecurring(three, TZ, "2026-12-02")[0]).toMatchObject({ frequency: "weekly", nextDue: "2026-12-08" });
  });

  it("ignores irregular shops, changing amounts, money received and unknown merchants", () => {
    const rows = [
      pay("Demo Cafe", "12.00", "2026-10-02"), pay("Demo Cafe", "12.00", "2026-10-09"), pay("Demo Cafe", "12.00", "2026-11-20"),
      pay("Demo Mall", "40.00", "2026-10-05"), pay("Demo Mall", "250.00", "2026-11-05"),
      pay("Demo Employer", "3000.00", "2026-10-25", { entry_type: "income" }), pay("Demo Employer", "3000.00", "2026-11-25", { entry_type: "income" }),
      pay("Unknown Merchant", "10.00", "2026-10-05"), pay("Unknown Merchant", "10.00", "2026-11-05"),
    ];
    expect(detectRecurring(rows, TZ, "2026-12-01")).toEqual([]);
  });

  it("needs three payments before calling everyday spending a bill", () => {
    const two = [pay("Demo Kopitiam", "38.50", "2026-10-02", { category: "Food & Drink" }), pay("Demo Kopitiam", "38.50", "2026-11-02", { category: "Food & Drink" })];
    expect(detectRecurring(two, TZ, "2026-11-20")).toEqual([]);
    const three = [pay("Demo Kopitiam", "38.50", "2026-09-02", { category: "Food & Drink" }), ...two];
    expect(detectRecurring(three, TZ, "2026-11-20")).toHaveLength(1);
  });

  it("does not count two payments on the same day as two months", () => {
    const rows = [pay("Demo Stream", "39.90", "2026-10-03"), pay("Demo Stream", "39.90", "2026-11-03"), pay("Demo Stream", "39.90", "2026-11-03")];
    expect(detectRecurring(rows, TZ, "2026-11-20")[0]).toMatchObject({ count: 2 });
  });

  it("drops a subscription that stopped, and anything already known", () => {
    const rows = [pay("Demo Stream", "39.90", "2026-08-03"), pay("Demo Stream", "39.90", "2026-09-03")];
    expect(detectRecurring(rows, TZ, "2026-12-01")).toEqual([]);
    const live = [pay("Demo Stream", "39.90", "2026-10-03"), pay("Demo Stream", "39.90", "2026-11-03")];
    expect(detectRecurring(live, TZ, "2026-11-20", new Set(["demo stream|MYR"]))).toEqual([]);
    expect(detectRecurring(live, TZ, "2026-11-20", new Set(["demo stream|SGD"]))).toHaveLength(1);
  });
});

describe("when a bill is due", () => {
  it("counts down to the due date and flags it as due soon", () => {
    const s = billSchedule(bill(), [], TZ, "2026-12-03");
    expect(s).toMatchObject({ due: "2026-12-05", daysUntil: 2, dueSoon: true, overdue: false, lastPaid: null });
    expect(billSchedule(bill(), [], TZ, "2026-12-01").dueSoon).toBe(false);
  });

  it("moves on by itself when a matching payment arrives, even a few days early", () => {
    const s = billSchedule(bill(), [pay("Demo Fibre", "129.00", "2026-12-02")], TZ, "2026-12-03");
    expect(s).toMatchObject({ due: "2027-01-05", lastPaid: "2026-12-02", dueSoon: false });
  });

  it("is not fooled by last month's payment or a different amount", () => {
    const rows = [pay("Demo Fibre", "129.00", "2026-11-05"), pay("Demo Fibre", "20.00", "2026-12-04")];
    expect(billSchedule(bill(), rows, TZ, "2026-12-04").due).toBe("2026-12-05");
  });

  it("shows a late bill as late, and a very late payment catches up", () => {
    expect(billSchedule(bill(), [], TZ, "2026-12-08")).toMatchObject({ daysUntil: -3, overdue: true, dueSoon: true });
    const caughtUp = billSchedule(bill({ next_due: "2026-10-05" }), [pay("Demo Fibre", "129.00", "2026-12-06")], TZ, "2026-12-07");
    expect(caughtUp.due).toBe("2027-01-05");
  });

  it("never matches a bill added by hand without a merchant", () => {
    expect(billSchedule(bill({ match_key: null }), [pay("Demo Fibre", "129.00", "2026-12-04")], TZ, "2026-12-04").due).toBe("2026-12-05");
  });
});

describe("friendly words", () => {
  it("describes the due date simply", () => {
    expect(dueText({ due: "2026-12-03", daysUntil: 0 })).toBe("Due today");
    expect(dueText({ due: "2026-12-04", daysUntil: 1 })).toBe("Due tomorrow");
    expect(dueText({ due: "2026-12-06", daysUntil: 3 })).toBe("Due in 3 days");
    expect(dueText({ due: "2026-12-20", daysUntil: 17 })).toBe("Due on 20 Dec");
    expect(dueText({ due: "2026-12-01", daysUntil: -2 })).toBe("2 days late");
  });

  it("writes the reminder like a person would", () => {
    expect(plain(reminderText(bill(), { due: "2026-12-04", daysUntil: 1 }))).toBe("Demo Fibre (RM 129.00) is due tomorrow.");
    expect(plain(reminderText(bill(), { due: "2026-12-06", daysUntil: 3 }))).toBe("Demo Fibre (RM 129.00) is due in 3 days, on 6 Dec.");
    expect(plain(reminderText(bill(), { due: "2026-12-01", daysUntil: -2 }))).toContain("was due on 1 Dec. Paid already?");
  });

  it("averages weekly and yearly bills into a monthly cost", () => {
    expect(monthlyCents({ amount: "12.00", frequency: "weekly" })).toBe(5200);
    expect(monthlyCents({ amount: "120.00", frequency: "yearly" })).toBe(1000);
    expect(monthlyCents({ amount: "58.00", frequency: "monthly" })).toBe(5800);
  });
});

describe("bills overview", () => {
  it("sorts bills, keeps currencies apart and hides suggestions already answered", () => {
    const rows: BillRow[] = [
      bill({ id: "a", name: "Later", match_key: null, next_due: "2026-12-20" }),
      bill({ id: "b", name: "Sooner", match_key: null, next_due: "2026-12-04", amount: "10.00" }),
      bill({ id: "c", name: "SG Plan", match_key: null, currency: "SGD", amount: "30.00", next_due: "2026-12-25" }),
      bill({ id: "d", name: "Demo Kopi", match_key: "demo kopi", status: "dismissed" }),
    ];
    const expenses = [pay("Demo Kopi", "12.00", "2026-10-15"), pay("Demo Kopi", "12.00", "2026-11-15")];
    const o = billsOverview(rows, expenses, TZ, "2026-12-03");
    expect(o.bills.map((v) => v.bill.name)).toEqual(["Sooner", "Later", "SG Plan"]);
    expect(o.dueSoon.map((v) => v.bill.name)).toEqual(["Sooner"]);
    expect(o.suggestions).toEqual([]);
    expect(o.dismissed.map((b) => b.id)).toEqual(["d"]);
    expect(o.monthlyByCurrency).toEqual([{ currency: "MYR", cents: 13900 }, { currency: "SGD", cents: 3000 }]);
  });
});
