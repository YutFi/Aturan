import { describe, expect, it } from "vitest";
import { BANK_IDS, METHOD_IDS, availableMethods, cleanIds, computeStatus, describeCapture, detectDevice, iosChoiceFromStored, iosStepFromUrl, parseStep, resumeStep, type SetupRow } from "@/lib/autotrack";
import { CONNECT_TUTORIALS, TUTORIALS } from "@/lib/autotrack-steps";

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
  it("is set up on iPhone once the guide is finished, with no test needed", () => {
    expect(computeStatus(row({ current_step: 5, completed_at: "2026-12-03T00:00:00Z", banks: ["maybank"], methods: ["ios-notification"], platform: "ios" }))).toBe("connected");
  });
  it("is not set up if the guide was only skipped", () => {
    expect(computeStatus(row({ skipped: true }))).toBe("not_configured");
  });
  it("needs a verified phone on Android, where the app reports in", () => {
    const done = { current_step: 6, completed_at: "2026-12-03T00:00:00Z", banks: ["maybank"], platform: "android" };
    expect(computeStatus(row(done))).toBe("in_progress");
    expect(computeStatus(row({ ...done, verified_at: "2026-12-03T00:01:00Z" }))).toBe("connected");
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
    for (const [method, steps] of [...Object.entries(TUTORIALS), ...Object.entries(CONNECT_TUTORIALS)]) {
      expect(steps.length).toBeGreaterThanOrEqual(2);
      for (const step of steps) {
        expect(step.title.length).toBeGreaterThan(3);
        expect(step.body.length).toBeGreaterThan(10);
      }
      if (method !== "ios-notification") expect(steps.map((s) => s.title).join(" ")).not.toMatch(/Notification trigger/);
    }
  });
});

describe("connect tutorials", () => {
  it("never ask the person to copy or paste a key", () => {
    for (const steps of Object.values(CONNECT_TUTORIALS)) {
      const text = steps.flatMap((s) => [s.title, s.body, ...(s.parts ?? []).flatMap((p) => [p.title, p.body])]).join(" ");
      expect(text).not.toMatch(/paste your|PASTE-KEY|copy your key/i);
      expect(steps.flatMap((s) => s.parts ?? []).some((p) => p.panel === "connect")).toBe(true);
    }
  });
  it("keep the old paste steps while the new Shortcut is being tested", () => {
    expect(JSON.stringify(TUTORIALS)).toMatch(/Paste your Aturan key/);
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
    expect(parseStep("6")).toBe(6);
    expect(parseStep(["4", "2"])).toBe(4);
    expect(parseStep("0")).toBeNull();
    expect(parseStep("7")).toBeNull();
    expect(parseStep("abc", 2)).toBe(2);
    expect(parseStep(undefined)).toBeNull();
  });
  it("maps the stored iOS answer back", () => {
    expect(iosChoiceFromStored("27+")).toBe("27-plus");
    expect(iosChoiceFromStored("older")).toBe("26-or-older");
    expect(iosChoiceFromStored(null)).toBe("not-sure");
  });
});

describe("iPhone guide step numbers", () => {
  it("shifts old ?step= links past the removed apps page and keeps them in range", () => {
    expect([1, 2, 3, 4, 5, 6].map(iosStepFromUrl)).toEqual([1, 2, 2, 3, 4, 4]);
  });
  it("resumes part way without landing on the finish page or on Shortcut steps with no iPhone chosen", () => {
    expect(resumeStep(null)).toBe(1);
    expect(resumeStep(row({ completed_at: "2026-12-03T00:00:00Z", current_step: 4 }))).toBe(2);
    expect(resumeStep(row({ current_step: 5 }))).toBe(2);
    expect(resumeStep(row({ current_step: 4, methods: ["ios-notification"] }))).toBe(3);
    expect(resumeStep(row({ current_step: 2 }))).toBe(2);
  });
});
