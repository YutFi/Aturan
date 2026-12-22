import { describe, expect, it } from "vitest";
import { FAQ, getProgress, type SetupFacts } from "@/lib/setup-assistant";
import { parseTicks } from "@/components/setup/assistant/use-ticks";

const facts = (over: Partial<SetupFacts> = {}): SetupFacts => ({
  platform: "ios", hasKey: false, keyUsed: false, capturedCount: 0, confirmed: {}, ...over,
});
const ids = (p: ReturnType<typeof getProgress>) => p.steps.map((s) => `${s.id}:${s.state}`);

describe("getProgress (iPhone)", () => {
  it("starts at adding the Shortcut for someone brand new", () => {
    const p = getProgress(facts());
    expect(p.next?.id).toBe("shortcut");
    expect(ids(p)).toEqual(["shortcut:next", "key:later", "apps:later", "automation:later", "payment:later"]);
    expect(p.doneCount).toBe(0);
    expect(p.allDone).toBe(false);
  });

  it("treats an unknown device like an iPhone", () => {
    expect(getProgress(facts({ platform: "unknown" })).steps.map((s) => s.id)).toContain("automation");
  });

  it("moves on one step at a time as the person ticks", () => {
    expect(getProgress(facts({ confirmed: { shortcut: true } })).next?.id).toBe("key");
    expect(getProgress(facts({ hasKey: true, confirmed: { shortcut: true, key: true } })).next?.id).toBe("apps");
    expect(getProgress(facts({ hasKey: true, confirmed: { shortcut: true, key: true, apps: true } })).next?.id).toBe("automation");
    const last = getProgress(facts({ hasKey: true, confirmed: { shortcut: true, key: true, apps: true, automation: true } }));
    expect(last.next?.id).toBe("payment");
    expect(last.doneCount).toBe(4);
  });

  it("does not count a ticked key step when no key exists", () => {
    const p = getProgress(facts({ hasKey: false, confirmed: { shortcut: true, key: true } }));
    expect(p.next?.id).toBe("key");
    expect(p.next?.canTick).toBe(false);
  });

  it("lets the person tick the key step only after a key is made, and says what to do", () => {
    const p = getProgress(facts({ hasKey: true, confirmed: { shortcut: true } }));
    expect(p.next).toMatchObject({ id: "key", canTick: true });
    expect(p.next?.how).toMatch(/Connect my Shortcut/);
  });

  it("takes the Shortcut contacting Aturan as proof the Shortcut and key work", () => {
    const p = getProgress(facts({ hasKey: true, keyUsed: true }));
    expect(ids(p).slice(0, 2)).toEqual(["shortcut:done", "key:done"]);
    expect(p.steps[0].proven).toBe(true);
    expect(p.next?.id).toBe("apps");
  });

  it("takes a received payment as proof that every step works", () => {
    const p = getProgress(facts({ hasKey: true, keyUsed: true, capturedCount: 3 }));
    expect(p.allDone).toBe(true);
    expect(p.next).toBeNull();
    expect(p.warning).toBeNull();
    expect(p.steps.every((s) => s.state === "done")).toBe(true);
  });

  it("never asks the person to tick the payment step", () => {
    const p = getProgress(facts({ hasKey: true, confirmed: { shortcut: true, key: true, apps: true, automation: true } }));
    expect(p.next).toMatchObject({ id: "payment", canTick: false, action: null });
  });

  it("warns when the Shortcut has reached Aturan but no payment was saved", () => {
    const p = getProgress(facts({ hasKey: true, keyUsed: true, confirmed: { apps: true, automation: true } }));
    expect(p.next?.id).toBe("payment");
    expect(p.warning).toMatch(/no payment has been saved/);
    expect(getProgress(facts({ hasKey: true, confirmed: { shortcut: true, key: true, apps: true, automation: true } })).warning).toBeNull();
  });
});

describe("getProgress (Android)", () => {
  it("has two steps: the app, then the first payment", () => {
    const p = getProgress(facts({ platform: "android" }));
    expect(ids(p)).toEqual(["android-app:next", "payment:later"]);
    expect(getProgress(facts({ platform: "android", confirmed: { "android-app": true } })).next?.id).toBe("payment");
    expect(getProgress(facts({ platform: "android", capturedCount: 1 })).allDone).toBe(true);
  });
});

describe("parseTicks", () => {
  it("keeps only known steps that are exactly true", () => {
    expect(parseTicks('{"shortcut":true,"apps":"yes","bogus":true,"automation":true}')).toEqual({ shortcut: true, automation: true });
  });
  it("shrugs off empty or broken storage", () => {
    expect(parseTicks("")).toEqual({});
    expect(parseTicks("{oops")).toEqual({});
    expect(parseTicks("null")).toEqual({});
    expect(parseTicks("[1]")).toEqual({});
  });
});

describe("FAQ", () => {
  it("has unique ids, plain answers and safe internal links", () => {
    expect(new Set(FAQ.map((f) => f.id)).size).toBe(FAQ.length);
    for (const f of FAQ) {
      expect(f.q.length).toBeGreaterThan(10);
      expect(f.a.length).toBeGreaterThan(40);
      if (f.link) expect(f.link.href.startsWith("/")).toBe(true);
    }
  });
  it("never asks for or shows a key, and mentions no outside services", () => {
    const text = FAQ.map((f) => `${f.q} ${f.a}`).join(" ");
    expect(text).not.toMatch(/atr_[a-z0-9]/i);
    expect(text).not.toMatch(/\bAI\b|ChatGPT|OpenAI/);
  });
});
