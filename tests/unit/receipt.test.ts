import { describe, expect, it } from "vitest";
import { parseReceipt } from "@/lib/receipt";
import { RECEIPTS } from "../fixtures/receipts";

const NOW = new Date("2026-12-22T08:00:00Z");

describe("parseReceipt on synthetic receipts", () => {
  for (const r of RECEIPTS) {
    it(`reads ${r.id}`, () => {
      const out = parseReceipt(r.lines.join("\n"), { now: NOW });
      expect(out.total).toBe(r.expect.total);
      expect(out.merchant).toBe(r.expect.merchant);
      if (r.expect.date) expect(out.date).toBe(r.expect.date);
      if (r.expect.category) expect(out.category).toBe(r.expect.category);
    });
  }
});

describe("parseReceipt details", () => {
  it("does not take cash or change for the total", () => {
    const out = parseReceipt("SHOP A\nTOTAL 12.30\nCASH 50.00\nCHANGE 37.70", { now: NOW });
    expect(out.total).toBe("12.30");
    expect(out.confidence).toBe("medium");
  });

  it("offers the total plus rounding as an alternative", () => {
    const out = parseReceipt("SHOP A\nTOTAL 12.28\nROUNDING 0.02\nCASH 20.00", { now: NOW });
    expect(out.total).toBe("12.28");
    expect(out.alternatives).toContain("12.30");
  });

  it("marks a guess with no label as low confidence", () => {
    expect(parseReceipt("SHOP A\nRoti 2.50\nSusu 6.90", { now: NOW }).confidence).toBe("low");
  });

  it("returns null total for text with no amount", () => {
    const out = parseReceipt("blurry nothing here", { now: NOW });
    expect(out.total).toBeNull();
    expect(out.confidence).toBe("low");
  });

  it("ignores long digit runs such as barcodes and phone numbers", () => {
    const out = parseReceipt("SHOP A\nTel 03-5555.0101\nTOTAL 5.00\n8901234567890", { now: NOW });
    expect(out.total).toBe("5.00");
  });

  it("drops a date that is in the future or years old", () => {
    expect(parseReceipt("SHOP A\n01/01/2031\nTOTAL 5.00", { now: NOW }).date).toBeNull();
    expect(parseReceipt("SHOP A\n01/01/2019\nTOTAL 5.00", { now: NOW }).date).toBeNull();
  });

  it("detects the currency when it is printed", () => {
    expect(parseReceipt("SHOP A\nTOTAL RM 5.00", { now: NOW }).currency).toBe("MYR");
    expect(parseReceipt("SHOP A\nTOTAL 5.00", { now: NOW }).currency).toBeNull();
  });
});
