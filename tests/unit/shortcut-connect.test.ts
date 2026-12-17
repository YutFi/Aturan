import { describe, expect, it } from "vitest";
import { CONNECT_PREFIX, buildConnectUrl, getConnectMode } from "@/lib/shortcut-connect";

const base = { shortcutUrl: "https://www.icloud.com/shortcuts/aaaaaaaaaaaaaaaa" };
const other = "https://www.icloud.com/shortcuts/bbbbbbbbbbbbbbbb";

describe("buildConnectUrl", () => {
  it("opens the Shortcut named Aturan with the key as text input", () => {
    const url = buildConnectUrl("abc123_-XYZ");
    expect(url).toBe(`shortcuts://x-callback-url/run-shortcut?name=Aturan&input=text&text=${encodeURIComponent(`${CONNECT_PREFIX}abc123_-XYZ`)}`);
    const q = new URL(url!).searchParams;
    expect(q.get("text")).toBe("aturan-key:abc123_-XYZ");
  });
  it("escapes odd characters so the key survives the trip", () => {
    const q = new URL(buildConnectUrl("a b&c=d/e+f")!).searchParams;
    expect(q.get("text")).toBe("aturan-key:a b&c=d/e+f");
    expect(q.get("name")).toBe("Aturan");
  });
  it("gives nothing for an empty key", () => {
    expect(buildConnectUrl("")).toBeNull();
    expect(buildConnectUrl("   ")).toBeNull();
  });
});

describe("getConnectMode", () => {
  it("is off by default", () => {
    expect(getConnectMode({}, base, {})).toEqual({ connect: false, shortcutUrl: base.shortcutUrl });
  });
  it("is on for everyone with the environment switch", () => {
    expect(getConnectMode({}, base, { NEXT_PUBLIC_SHORTCUT_CONNECT: "1", VERCEL_ENV: "production" }).connect).toBe(true);
  });
  it("can be turned on from the address on previews, with another Shortcut link", () => {
    expect(getConnectMode({ connect: "1", shortcut: other }, base, { VERCEL_ENV: "preview" })).toEqual({ connect: true, shortcutUrl: other });
  });
  it("ignores a link that is not an iCloud Shortcuts link", () => {
    expect(getConnectMode({ connect: "1", shortcut: "https://evil.example/x" }, base, {}).shortcutUrl).toBe(base.shortcutUrl);
  });
  it("never takes the address overrides on Production", () => {
    expect(getConnectMode({ connect: "1", shortcut: other }, base, { VERCEL_ENV: "production" })).toEqual({ connect: false, shortcutUrl: base.shortcutUrl });
  });
});
