import { describe, expect, it } from "vitest";
import { parseTransaction } from "@/lib/parser";

describe("other currencies are read so they can be converted to ringgit", () => {
  const p = (text: string) => parseTransaction(text, { source: "Test" });
  it("reads currency codes before or after the amount", () => {
    expect(p("You paid EUR 12.50 to Synthetic Bistro")).toMatchObject({ amount: "12.50", currency: "EUR", canAutoSave: true });
    expect(p("Card spent 1,500 JPY at Demo Ramen")).toMatchObject({ amount: "1500.00", currency: "JPY" });
    expect(p("Payment of THB 250.00 to Test Market")).toMatchObject({ amount: "250.00", currency: "THB" });
  });
  it("reads the euro and pound symbols", () => {
    expect(p("You paid €9.90 to Demo Cafe")).toMatchObject({ amount: "9.90", currency: "EUR" });
    expect(p("You paid £4.20 to Demo Pub")).toMatchObject({ amount: "4.20", currency: "GBP" });
  });
  it("still reads the original four and ignores words that are not amounts", () => {
    expect(p("You paid RM7.00 to Test Cafe")).toMatchObject({ amount: "7.00", currency: "MYR" });
    expect(p("You paid USD 10.00 to Test Shop")).toMatchObject({ amount: "10.00", currency: "USD" });
    expect(p("Thanks for the AUD").amount).toBeNull();
  });
  it("keeps the merchant clean when the amount uses a new currency", () => {
    expect(p("You paid EUR 12.50 to Synthetic Bistro via card").merchant).toBe("Synthetic Bistro");
  });
});
