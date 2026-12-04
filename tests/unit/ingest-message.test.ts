import { describe, expect, it } from "vitest";
import { describeSaved } from "@/lib/ingest-message";

const base = { amount: "12.50", currency: "MYR", merchant: "Shell", category: "Fuel", fromAccount: null, toAccount: null };

describe("describeSaved", () => {
  it("says what was spent, where and in which category", () => {
    expect(describeSaved({ ...base, entryType: "expense" })).toBe("Successfully entered RM 12.50 from Shell into Aturan!");
  });
  it("leaves out the shop when there is none", () => {
    expect(describeSaved({ ...base, merchant: "", entryType: "expense" })).toBe("Successfully entered RM 12.50 into Aturan!");
  });
  it("says money received", () => {
    expect(describeSaved({ ...base, entryType: "income", merchant: "Ali" })).toBe("Successfully entered RM 12.50 received from Ali into Aturan!");
  });
  it("says a top-up with both accounts", () => {
    expect(describeSaved({ ...base, entryType: "topup", fromAccount: "Maybank", toAccount: "Touch 'n Go" })).toBe("Successfully entered a RM 12.50 top-up from Maybank to Touch 'n Go into Aturan!");
  });
});
