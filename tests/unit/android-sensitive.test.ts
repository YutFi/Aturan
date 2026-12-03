import { describe, expect, it } from "vitest";
import { looksSensitive } from "@/lib/android/sensitive";

describe("looksSensitive (one-time codes and passwords)", () => {
  it.each([
    "Your Maybank TAC is 483920. Do not share it with anyone.",
    "OTP: 551203 for login",
    "Your one-time password is 9921",
    "Kod pengesahan anda ialah 772211",
    "Use verification code 30412 to sign in",
    "123456 is your security code",
    "Your password is reset. New password: 1234abcd",
  ])("flags %s", (text) => {
    expect(looksSensitive(text)).toBe(true);
  });

  it.each([
    "RM25.90 spent at Synthetic Cafe using card ending 1234",
    "You've received RM1,250.00 from TEST PERSON via DuitNow",
    "Card ending 4321 used for RM1,234.50 at SYNTHETIC MART. Never share your TAC.",
    "Transfer of RM50.00 to TEST PERSON successful. Ref 88812",
    "Reminder: lunch at 1pm",
  ])("lets through %s", (text) => {
    expect(looksSensitive(text)).toBe(false);
  });
});
