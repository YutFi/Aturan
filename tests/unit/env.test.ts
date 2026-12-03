import { describe, expect, it } from "vitest";
import { cleanSecretValue, normalizeSupabaseUrl } from "@/lib/env";

describe("normalizeSupabaseUrl", () => {
  it("leaves a plain project address alone", () => {
    expect(normalizeSupabaseUrl("https://abcd.supabase.co")).toBe("https://abcd.supabase.co");
  });
  it("drops /rest/v1 and any trailing slash pasted from the Data API page", () => {
    expect(normalizeSupabaseUrl("https://abcd.supabase.co/rest/v1/")).toBe("https://abcd.supabase.co");
    expect(normalizeSupabaseUrl("https://abcd.supabase.co/")).toBe("https://abcd.supabase.co");
  });
  it("trims spaces and keeps a local test address with its port", () => {
    expect(normalizeSupabaseUrl("  http://127.0.0.1:9998/ ")).toBe("http://127.0.0.1:9998");
  });
  it("returns undefined when empty", () => {
    expect(normalizeSupabaseUrl("")).toBeUndefined();
    expect(normalizeSupabaseUrl(undefined)).toBeUndefined();
  });
});


describe("cleanSecretValue", () => {
  it("removes stray spaces, new lines and quotes from a pasted key", () => {
    expect(cleanSecretValue('  "sb_secret_abc123"\n')).toBe("sb_secret_abc123");
    expect(cleanSecretValue("sb_secret_abc​123 ")).toBe("sb_secret_abc123");
  });
  it("returns nothing for an empty value", () => {
    expect(cleanSecretValue("  \n")).toBeUndefined();
    expect(cleanSecretValue(undefined)).toBeUndefined();
  });
});
