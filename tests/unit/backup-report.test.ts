import { describe, expect, it } from "vitest";
import { buildReportBundle } from "@/lib/backup/bundle";
import { buildReportPdf } from "@/lib/backup/pdf";
import { buildBackupJson, fileNamesFor, folderPathFor, parsePeriod } from "@/lib/backup/report";
import { expense } from "../helpers/backup-fakes";
import { decryptSecret, encryptSecret, signValue, verifySigned } from "@/lib/drive/crypto";
import { buildAuthUrl, emailFromIdToken, hasDriveScope } from "@/lib/drive/google";
import { randomBytes } from "node:crypto";

const TZ = "Asia/Kuala_Lumpur";
const ym = { year: 2026, month: 10 };

function sample() {
  const rows = [
    expense("u", "2026-10-02T04:00:00Z", { amount: "10.00" }),
    expense("u", "2026-10-03T04:00:00Z", { amount: "30.50", merchant: "=HYPERLINK(\"http://x\")", category: "Shopping" }),
    expense("u", "2026-10-04T04:00:00Z", { amount: "5.00", currency: "SGD", merchant: "Café Ünï — 咖啡" }),
  ];
  return rows.map(({ user_id: _u, ...r }) => { void _u; return r; });
}

const budgets = [{ id: "b1", category: "Overall", amount: "30.00", currency: "MYR", period: "monthly" }];

describe("monthly report", () => {
  const bundle = buildReportBundle({
    ym, timezone: TZ, expenses: sample(), budgets, previous: { "2026-09": { MYR: 2000 } },
    generatedAt: "2026-12-02T06:00:00.000Z", preferredCurrency: "MYR",
  });

  it("keeps currencies separate and computes totals, average, highest and lowest", () => {
    const [myr, sgd] = bundle.report.currencies;
    expect(myr.currency).toBe("MYR");
    expect(myr.totalCents).toBe(4050);
    expect(myr.averageCents).toBe(2025);
    expect(myr.highest?.cents).toBe(3050);
    expect(myr.lowest?.cents).toBe(1000);
    expect(sgd.totalCents).toBe(500);
  });

  it("reports budget usage and comparison with earlier months", () => {
    const myr = bundle.report.currencies[0];
    expect(myr.budgets[0]).toMatchObject({ category: "Overall", spentCents: 4050, exceeded: true });
    expect(myr.previous[0]).toMatchObject({ period: "2026-09", totalCents: 2000, changePercent: 102 });
    expect(myr.previous[1].totalCents).toBeNull();
  });

  it("CSV neutralises spreadsheet formulas and uses the user's time zone", () => {
    const csv = new TextDecoder().decode(bundle.csvBytes);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv.split("\r\n")[1].startsWith("2026-10-02 12:00:00")).toBe(true); // 04:00Z = 12:00 in KL
  });

  it("JSON backup has format, period, count and every record, without any user id", () => {
    const json = JSON.parse(new TextDecoder().decode(bundle.jsonBytes));
    expect(json).toMatchObject({ format: "aturan-monthly-backup", version: 1, period: "2026-10", expense_count: 3 });
    expect(json.expenses).toHaveLength(3);
    expect(JSON.stringify(json)).not.toContain("user_id");
  });

  it("PDF is a well-formed document even with non-Latin text", () => {
    const pdf = buildReportPdf(bundle.report);
    const text = Buffer.from(pdf).toString("latin1");
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    const start = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(start, start + 4)).toBe("xref");
    // every xref offset points at "N 0 obj"
    const entries = [...text.slice(start).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
    entries.forEach((off, i) => expect(text.slice(off, off + 12)).toMatch(new RegExp(`^${i + 1} 0 obj`)));
    expect(text).toContain("Monthly report - October 2026");
  });

  it("PDF handles an empty month and many records without throwing", () => {
    const empty = buildReportBundle({ ym, timezone: TZ, expenses: [], budgets: [], previous: {}, generatedAt: "2026-12-02T00:00:00Z", preferredCurrency: "MYR" });
    expect(buildReportPdf(empty.report).length).toBeGreaterThan(500);
    const many = Array.from({ length: 300 }, (_, i) => { const { user_id: _u, ...r } = expense("u", `2026-10-${String((i % 28) + 1).padStart(2, "0")}T04:00:00Z`, { merchant: `Shop ${i}`, amount: String(i + 1) }); void _u; return r; });
    const big = buildReportBundle({ ym, timezone: TZ, expenses: many, budgets, previous: {}, generatedAt: "2026-12-02T00:00:00Z", preferredCurrency: "MYR" });
    expect(buildReportPdf(big.report).length).toBeGreaterThan(1000);
  });

  it("names and folders follow the spec", () => {
    expect(fileNamesFor("2026-10")).toEqual({
      pdf: "Aturan_Report_2026-10-01_to_2026-10-31.pdf",
      csv: "Aturan_Transactions_2026-10-01_to_2026-10-31.csv",
      json: "Aturan_Backup_2026-10-01_to_2026-10-31.json",
    });
    expect(fileNamesFor("2028-02").json).toBe("Aturan_Backup_2028-02-01_to_2028-02-29.json"); // leap year
    expect(folderPathFor(ym)).toEqual(["Aturan Archive", "2026"]);
    expect(parsePeriod("2026-13")).toBeNull();
    expect(buildBackupJson({ ym, timezone: TZ, expenses: [], budgets: [], generatedAt: "x" }).expense_count).toBe(0);
  });
});

describe("token encryption and OAuth helpers", () => {
  const key = randomBytes(32);

  it("round-trips a secret and never stores it in the clear", () => {
    const enc = encryptSecret("1//refresh-token-synthetic", key);
    expect(enc).not.toContain("refresh-token");
    expect(decryptSecret(enc, key)).toBe("1//refresh-token-synthetic");
    expect(encryptSecret("same", key)).not.toBe(encryptSecret("same", key));
  });

  it("rejects tampering and the wrong key", () => {
    const enc = encryptSecret("secret", key);
    const parts = enc.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => decryptSecret(parts.join("."), key)).toThrow();
    expect(() => decryptSecret(enc, randomBytes(32))).toThrow();
  });

  it("signs and verifies state values", () => {
    const signed = signValue("abc|123", key);
    expect(verifySigned(signed, key)).toBe("abc|123");
    expect(verifySigned(signed.replace("abc", "abd"), key)).toBeNull();
    expect(verifySigned("nodot", key)).toBeNull();
  });

  it("asks only for the minimum scopes with offline access and PKCE", () => {
    const url = new URL(buildAuthUrl({ clientId: "cid", redirectUri: "https://x.test/cb", state: "s", codeChallenge: "c" }));
    expect(url.searchParams.get("scope")).toBe("openid email https://www.googleapis.com/auth/drive.file");
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(hasDriveScope("openid email https://www.googleapis.com/auth/drive.file")).toBe(true);
    expect(hasDriveScope("openid email")).toBe(false);
  });

  it("reads the email from an id token and tolerates junk", () => {
    const payload = Buffer.from(JSON.stringify({ email: "person@example.test" })).toString("base64url");
    expect(emailFromIdToken(`h.${payload}.s`)).toBe("person@example.test");
    expect(emailFromIdToken("junk")).toBeNull();
  });
});
