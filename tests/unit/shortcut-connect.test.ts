import { describe, expect, it } from "vitest";
import { CONNECT_PREFIX, buildConnectUrl } from "@/lib/shortcut-connect";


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
