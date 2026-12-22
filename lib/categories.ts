export const CATEGORIES = [
  "Food & Drink",
  "Transport",
  "Fuel",
  "Tolls & Parking",
  "Groceries",
  "Bills & Utilities",
  "Shopping",
  "Entertainment",
  "Other",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const PAYMENT_METHODS = [
  "DuitNow QR",
  "PayNow",
  "Apple Pay",
  "Auto-Debit",
  "GrabPay",
  "Touch 'n Go eWallet",
  "Setel",
  "Boost",
  "ShopeePay",
  "Card",
  "Bank Transfer",
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** Aturan shows ringgit only. The others can be paid or received and are converted to MYR on save. */
export const CURRENCIES = ["MYR", "SGD", "USD", "IDR", "EUR", "GBP", "JPY", "THB", "AUD", "CNY", "HKD", "KRW", "INR", "PHP"] as const;
export type SupportedCurrency = (typeof CURRENCIES)[number];

export const UNKNOWN_MERCHANT = "Unknown Merchant";

/** expense = money spent, income = money received, topup = money moved into your own wallet (not spending). */
export const ENTRY_TYPES = ["expense", "income", "topup"] as const;
export type EntryType = (typeof ENTRY_TYPES)[number];

export const ENTRY_TYPE_LABELS: Record<EntryType, string> = {
  expense: "Spent",
  income: "Received",
  topup: "Top-up",
};

/** E-wallets that can be topped up. The label is what is shown and stored. */
export const WALLETS = [
  { label: "Touch 'n Go eWallet", re: /touch\s*['’]?\s*n\s*['’]?\s*go|\btng\b/i },
  { label: "Setel", re: /\bsetel\b/i },
  { label: "GrabPay", re: /\bgrab\s*pay\b/i },
  { label: "Boost", re: /\bboost\b/i },
  { label: "ShopeePay", re: /\bshopee\s*pay\b/i },
] as const;
