import { describe, expect, it } from "vitest";
import { DEFAULT_SHORTCUT_URL, getShortcutUrl, parseShortcutUrl } from "@/lib/shortcut-link";

describe("parseShortcutUrl", () => {
  it("accepts an iCloud Shortcuts link", () => {
    expect(parseShortcutUrl("https://www.icloud.com/shortcuts/0123456789abcdef0123456789abcdef")).toBe("https://www.icloud.com/shortcuts/0123456789abcdef0123456789abcdef");
  });
  it("rejects anything else", () => {
    for (const bad of [undefined, "", "not a url", "http://www.icloud.com/shortcuts/0123456789abcdef", "https://evil.example/shortcuts/0123456789abcdef", "https://www.icloud.com.evil.example/shortcuts/0123456789abcdef", "https://www.icloud.com/other/0123456789abcdef", "https://www.icloud.com/shortcuts/", "javascript:alert(1)"]) {
      expect(parseShortcutUrl(bad as string | undefined), String(bad)).toBeNull();
    }
  });

  it("ships a valid default template link, overridable by the environment", () => {
    expect(parseShortcutUrl(DEFAULT_SHORTCUT_URL)).toBe(DEFAULT_SHORTCUT_URL);
    expect(getShortcutUrl()).toBe(DEFAULT_SHORTCUT_URL);
  });
});
