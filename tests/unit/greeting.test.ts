import { describe, expect, it } from "vitest";
import { cleanDisplayName, friendlyName, greetingFor } from "@/lib/greeting";

describe("greetingFor", () => {
  it.each([
    [5, "Good morning"], [11, "Good morning"], [12, "Good afternoon"], [16, "Good afternoon"],
    [17, "Good evening"], [21, "Good evening"], [22, "Hello"], [0, "Hello"], [4, "Hello"],
  ])("hour %i says %s", (hour, expected) => expect(greetingFor(hour)).toBe(expected));
});

describe("friendlyName", () => {
  it("makes a first name from an email", () => {
    expect(friendlyName("arif.lutfi123@example.test")).toBe("Arif");
    expect(friendlyName("SITI_nur@example.test")).toBe("Siti");
  });
  it("returns null when there is nothing sensible", () => {
    expect(friendlyName(null)).toBeNull();
    expect(friendlyName("x@example.test")).toBeNull();
    expect(friendlyName("12345@example.test")).toBeNull();
  });
});

describe("cleanDisplayName", () => {
  it("keeps letters, spaces and simple punctuation, drops the rest", () => {
    expect(cleanDisplayName("  Nur   Aisyah <b>! ")).toBe("Nur Aisyah b");
    expect(cleanDisplayName("O'Neil-Tan")).toBe("O'Neil-Tan");
  });
  it("keeps non-Latin names and limits length", () => {
    expect(cleanDisplayName("李小明")).toBe("李小明");
    expect(cleanDisplayName("a".repeat(100))).toHaveLength(40);
  });
});
