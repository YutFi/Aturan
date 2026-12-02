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

export const CURRENCIES = ["MYR", "SGD", "USD", "IDR"] as const;
export type SupportedCurrency = (typeof CURRENCIES)[number];

export const UNKNOWN_MERCHANT = "Unknown Merchant";
