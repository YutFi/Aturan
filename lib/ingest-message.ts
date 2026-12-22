import { centsToDecimalString, formatMoney, toCents } from "@/lib/money";

type Saved = {
  entryType: "expense" | "income" | "topup";
  amount: string;
  currency: string;
  merchant: string;
  category: string;
  fromAccount: string | null;
  toAccount: string | null;
  /** Set when `amount` was converted to ringgit from this other currency. */
  original?: { amount: string; currency: string } | null;
};

/** Money the way people write it on a phone: "RM12.50". Other currencies keep their usual symbol. */
function say(amount: string, currency: string): string {
  const cents = toCents(amount);
  return currency === "MYR" ? `RM${centsToDecimalString(cents)}` : formatMoney(cents, currency).replace(/\s+/g, " ");
}

/**
 * One plain, friendly sentence the Shortcut shows as its notification after a transaction is saved.
 * It only uses fields the parser already extracted (never the raw message) and never the secret.
 */
export function describeSaved(s: Saved): string {
  const money = say(s.amount, s.currency) + (s.original ? ` (${s.original.currency} ${s.original.amount})` : "");
  if (s.entryType === "topup") {
    const route = s.fromAccount && s.toAccount ? ` from ${s.fromAccount} to ${s.toAccount}` : "";
    return `Successfully entered a ${money} top-up${route} into Aturan!`;
  }
  if (s.entryType === "income") {
    return `Successfully entered ${money} received${s.merchant ? ` from ${s.merchant}` : ""} into Aturan!`;
  }
  return `Successfully entered ${money}${s.merchant ? ` from ${s.merchant}` : ""} into Aturan!`;
}

/** The short lines the Shortcut shows when something did not get saved. Plain words, no codes. */
export const FRIENDLY = {
  duplicate: "This payment is already in Aturan, so it was not added twice.",
  promotional: "Skipped. That looked like an advert, not a payment.",
  unreadable: "Aturan could not read this message. You can add it by hand in the app.",
  unauthorized: "Aturan does not recognise this Shortcut. Open Aturan, tap Setup and make a new key.",
  badRequest: "The Shortcut is missing something. Open Aturan, tap Setup and follow the steps again.",
  tooMany: "Too many messages at once. Please wait a minute and try again.",
  broken: "Something went wrong at Aturan. Please try again in a moment.",
} as const;
