import { describe, expect, it } from "vitest";
import { BANK_IDS, METHOD_IDS, availableMethods, cleanIds, computeStatus, describeCapture, detectDevice, iosChoiceFromStored, makeTestCode, parseStep, testMessage, type SetupRow } from "@/lib/autotrack";
import { TUTORIALS } from "@/lib/autotrack-steps";
import { parseTransaction } from "@/lib/parser";

const row = (over: Partial<SetupRow> = {}): SetupRow => ({
  current_step: 1, skipped: false, completed_at: null, banks: [], methods: [], platform: "unknown", os_version: null,
  test_code: null, test_started_at: null, verify_failed: false, verified_at: null, ...over,
});

describe("detectDevice", () => {
  it("recognises an iPhone, an iPad posing as a Mac, Android and a computer", () => {
    expect(detectDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X)").platform).toBe("ios");
    expect(detectDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5).platform).toBe("ios");
    expect(detectDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0).platform).toBe("other");
    expect(detectDevice("Mozilla/5.0 (Linux; Android 15; Pixel)").platform).toBe("android");
    expect(detectDevice("").platform).toBe("unknown");
  });
});

describe("availableMethods", () => {
  const by = (list: ReturnType<typeof availableMethods>, id: string) => list.find((o) => o.method.id === id)!;
  it("offers the notification trigger only on iOS 27 or later", () => {
    expect(by(availableMethods("ios", "27-plus"), "ios-notification")).toMatchObject({ available: true, recommended: true });
    expect(by(availableMethods("ios", "26-or-older"), "ios-notification").available).toBe(false);
    expect(by(availableMethods("ios", "not-sure"), "ios-notification").available).toBe(false);
  });
  it("offers only the notification way, and tells an older iPhone why not", () => {
    const list = availableMethods("ios", "26-or-older");
    expect(list.map((o) => o.method.id)).toEqual(["ios-notification"]);
    expect(list[0].note).toMatch(/iOS 27/);
  });
  it("offers nothing on Android and says why", () => {
    const list = availableMethods("android", "27-plus");
    expect(list.every((o) => !o.available && o.note.length > 20)).toBe(true);
  });
});

describe("computeStatus", () => {
  it("is not configured with no row or an untouched row", () => {
    expect(computeStatus(null)).toBe("not_configured");
    expect(computeStatus(row())).toBe("not_configured");
  });
  it("is in progress once something is chosen", () => {
    expect(computeStatus(row({ banks: ["maybank"] }))).toBe("in_progress");
    expect(computeStatus(row({ current_step: 3 }))).toBe("in_progress");
  });
  it("waits, fails, then connects only after the server has verified", () => {
    const testing = { test_code: "ABCDEF", test_started_at: "2026-12-03T00:00:00Z" };
    expect(computeStatus(row(testing))).toBe("waiting");
    expect(computeStatus(row({ ...testing, verify_failed: true }))).toBe("failed");
    expect(computeStatus(row({ ...testing, verified_at: "2026-12-03T00:01:00Z" }))).toBe("connected");
  });
  it("shows a failed re-test as failed even if an earlier test worked", () => {
    expect(computeStatus(row({ test_code: "ABCDEF", test_started_at: "2026-12-03T02:00:00Z", verified_at: "2026-12-03T00:01:00Z", verify_failed: true }))).toBe("failed");
  });
  it("is never connected just because the tutorial was finished", () => {
    expect(computeStatus(row({ current_step: 6, completed_at: "2026-12-03T00:00:00Z", banks: ["maybank"], methods: ["sms"] }))).not.toBe("connected");
  });
});

describe("test code and message", () => {
  it("makes a 6 character code from easy letters and digits", () => {
    for (let i = 0; i < 50; i++) expect(makeTestCode()).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  });
  it("sends a message the parser saves as a RM1.00 expense with the code in the shop name", () => {
    const parsed = parseTransaction(testMessage("K7P3QX"), { source: "Shortcut", timeZone: "Asia/Kuala_Lumpur" });
    expect(parsed.canAutoSave).toBe(true);
    expect(parsed.amount).toBe("1.00");
    expect(parsed.entryType).toBe("expense");
    expect(parsed.merchant.toUpperCase()).toContain("K7P3QX");
  });
});

describe("cleanIds", () => {
  it("keeps only known ids, once each, and caps the list", () => {
    expect(cleanIds(["maybank", "evil", "maybank", 5, "cimb"], BANK_IDS)).toEqual(["maybank", "cimb"]);
    expect(cleanIds("maybank", BANK_IDS)).toEqual([]);
    expect(cleanIds(["sms", "ios-notification"], METHOD_IDS)).toEqual(["ios-notification"]);
  });
});

describe("tutorials", () => {
  it("have plain, complete steps for every method and never claim a trigger that does not exist", () => {
    for (const [method, steps] of Object.entries(TUTORIALS)) {
      expect(steps.length).toBeGreaterThanOrEqual(4);
      for (const step of steps) {
        expect(step.title.length).toBeGreaterThan(3);
        expect(step.body.length).toBeGreaterThan(10);
      }
      if (method !== "ios-notification") expect(steps.map((s) => s.title).join(" ")).not.toMatch(/Notification trigger/);
    }
  });
});

describe("describeCapture, parseStep and iosChoiceFromStored", () => {
  it("formats a capture time in the given time zone", () => {
    expect(describeCapture("2026-12-03T01:41:00Z", "Asia/Kuala_Lumpur")).toMatch(/3 Dec/);
    expect(describeCapture(null, "Asia/Kuala_Lumpur")).toBeNull();
    expect(describeCapture("not a date", "Asia/Kuala_Lumpur")).toBeNull();
    expect(describeCapture("2026-12-03T01:41:00Z", "Not/AZone")).toBeNull();
  });
  it("keeps ?step= inside the wizard", () => {
    expect(parseStep("5")).toBe(5);
    expect(parseStep(["4", "2"])).toBe(4);
    expect(parseStep("0")).toBeNull();
    expect(parseStep("9")).toBeNull();
    expect(parseStep("abc", 2)).toBe(2);
    expect(parseStep(undefined)).toBeNull();
  });
  it("maps the stored iOS answer back", () => {
    expect(iosChoiceFromStored("27+")).toBe("27-plus");
    expect(iosChoiceFromStored("older")).toBe("26-or-older");
    expect(iosChoiceFromStored(null)).toBe("not-sure");
  });
});
