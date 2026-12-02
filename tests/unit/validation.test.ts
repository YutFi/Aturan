import { describe, expect, it } from "vitest";
import { safeNextPath, signInSchema, signUpSchema, fieldErrors } from "@/lib/validation";

describe("safeNextPath", () => {
  it("keeps same-site paths", () => {
    expect(safeNextPath("/budgets")).toBe("/budgets");
    expect(safeNextPath("/settings?tab=backup")).toBe("/settings?tab=backup");
  });

  it("rejects open redirects and junk", () => {
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "budgets", "/x\r\nSet-Cookie: a=b", undefined, 42]) {
      expect(safeNextPath(bad)).toBe("/dashboard");
    }
  });
});

describe("auth form validation", () => {
  it("normalises email and requires a password", () => {
    const ok = signInSchema.safeParse({ email: "  Test.User@Example.TEST ", password: "x" });
    expect(ok.success && ok.data.email).toBe("test.user@example.test");
    const bad = signInSchema.safeParse({ email: "not-an-email", password: "" });
    expect(bad.success).toBe(false);
    if (!bad.success) {
      const errors = fieldErrors(bad.error);
      expect(errors.email).toBeDefined();
      expect(errors.password).toBeDefined();
    }
  });

  it("enforces password length and confirmation on sign-up", () => {
    const short = signUpSchema.safeParse({ email: "a@example.test", password: "short", confirmPassword: "short" });
    expect(short.success).toBe(false);
    const mismatch = signUpSchema.safeParse({ email: "a@example.test", password: "longenough1", confirmPassword: "different1" });
    expect(!mismatch.success && fieldErrors(mismatch.error).confirmPassword).toBe("Passwords do not match.");
    const ok = signUpSchema.safeParse({ email: "a@example.test", password: "longenough1", confirmPassword: "longenough1" });
    expect(ok.success).toBe(true);
  });
});
