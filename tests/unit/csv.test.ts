import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "@/lib/csv";

describe("csv", () => {
  it("quotes commas, quotes and newlines", () => {
    expect(csvCell('Tom, "Jerry"')).toBe('"Tom, ""Jerry"""');
    expect(csvCell("a\nb")).toBe('"a\nb"');
    expect(csvCell("plain")).toBe("plain");
  });
  it("neutralises spreadsheet formulas", () => {
    for (const evil of ["=1+1", "+cmd", "-2+3", "@SUM(A1)", "\tx"]) expect(csvCell(evil).startsWith("'")).toBe(true);
    expect(csvCell("=HYPERLINK(\"http://x\",\"y\")")).toBe('"\'=HYPERLINK(""http://x"",""y"")"');
  });
  it("keeps normal numbers and empty values", () => {
    expect(csvCell("12.50")).toBe("12.50");
    expect(csvCell(null)).toBe("");
  });
  it("builds rows with CRLF endings", () => {
    expect(toCsv(["a", "b"], [["1", "x,y"]])).toBe('a,b\r\n1,"x,y"\r\n');
  });
});
