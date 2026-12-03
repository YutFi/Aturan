import { centsToDecimalString, formatMoney, toCents } from "@/lib/money";

type Saved = {
  entryType: "expense" | "income" | "topup";
  amount: string;
  currency: string;
  merchant: string;
  category: string;
  fromAccount: string | null;
  toAccount: string | null;
};

/**
 * One plain sentence the Shortcut can show as a notification after a transaction is saved.
 * It only uses fields the parser already extracted (never the raw message) and never the secret.
 */
export function describeSaved(s: Saved): string {
  const cents = toCents(s.amount);
  const money = s.currency === "MYR" ? `RM${centsToDecimalString(cents)}` : formatMoney(cents, s.currency).replace(/\s+/g, " ");
  if (s.entryType === "topup") {
    const route = s.fromAccount && s.toAccount ? ` from ${s.fromAccount} to ${s.toAccount}` : "";
    return `Saved: ${money} top-up${route}.`;
  }
  if (s.entryType === "income") {
    return `Saved: ${money} received${s.merchant ? ` from ${s.merchant}` : ""}.`;
  }
  const where = s.merchant ? ` at ${s.merchant}` : "";
  const cat = s.category ? ` (${s.category})` : "";
  return `Saved: ${money} spent${where}${cat}.`;
}
