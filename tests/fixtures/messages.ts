/**
 * SYNTHETIC notification texts for tests and the parser test page.
 * These are invented examples that imitate the general shape of bank and wallet
 * messages. They are not copied from real messages and contain no real
 * names, card numbers or account numbers. Never add real banking messages here.
 */
import type { Category, PaymentMethod, SupportedCurrency } from "@/lib/categories";
import type { Confidence } from "@/lib/parser";

export type Fixture = {
  id: string;
  label: string;
  source: string;
  text: string;
  expect: {
    kind: "transaction" | "income" | "topup" | "promotional" | "not_expense" | "unrecognised";
    entryType?: "expense" | "income" | "topup";
    fromAccount?: string | null;
    toAccount?: string | null;
    amount?: string | null;
    currency?: SupportedCurrency | null;
    merchant?: string;
    paymentMethod?: PaymentMethod | null;
    category?: Category;
    confidence?: Confidence;
    canAutoSave?: boolean;
  };
};

export const FIXTURES: Fixture[] = [
  // --- Banks (Malaysia) ---
  {
    id: "maybank-spent",
    label: "Maybank: spent at merchant",
    source: "Maybank Notification",
    text: "RM25.90 spent at McDonald's using card ending 1234 on 02/12/2026 13:45. Bal RM1,204.10.",
    expect: { kind: "transaction", amount: "25.90", currency: "MYR", merchant: "McDonald's", paymentMethod: "Card", category: "Food & Drink", confidence: "high", canAutoSave: true },
  },
  {
    id: "cimb-purchase",
    label: "CIMB: card purchase",
    source: "CIMB Notification",
    text: "CIMB: Purchase of MYR 89.50 at SHOPEE MALAYSIA with your debit card ending 0000. Available balance MYR 2,310.00.",
    expect: { kind: "transaction", amount: "89.50", currency: "MYR", merchant: "SHOPEE MALAYSIA", paymentMethod: "Card", category: "Shopping", canAutoSave: true },
  },
  {
    id: "publicbank-duitnow",
    label: "Public Bank: DuitNow payment",
    source: "Public Bank Notification",
    text: "PBe: DuitNow payment to Kedai Runcit Ali of RM12.00 successful. Ref 202612020001.",
    expect: { kind: "transaction", amount: "12.00", currency: "MYR", merchant: "Kedai Runcit Ali", paymentMethod: "Bank Transfer", canAutoSave: true },
  },
  {
    id: "rhb-qr",
    label: "RHB: DuitNow QR",
    source: "RHB Notification",
    text: "RHB: You paid RM8.50 to Tealive Taman Jaya via DuitNow QR. Ref no 998877.",
    expect: { kind: "transaction", amount: "8.50", currency: "MYR", merchant: "Tealive Taman Jaya", paymentMethod: "DuitNow QR", category: "Food & Drink", canAutoSave: true },
  },
  {
    id: "hlb-transfer",
    label: "Hong Leong: transfer to person",
    source: "Hong Leong Notification",
    text: "HLB Connect: Transfer to Test Person of RM150.00 is successful. Ref 12345678.",
    expect: { kind: "transaction", amount: "150.00", currency: "MYR", merchant: "Test Person", paymentMethod: "Bank Transfer", category: "Other", canAutoSave: true },
  },
  // --- Wallets ---
  {
    id: "grabpay",
    label: "GrabPay: ride",
    source: "Grab Notification",
    text: "You paid RM14.90 to Grab using GrabPay. Thanks for riding!",
    expect: { kind: "transaction", amount: "14.90", currency: "MYR", merchant: "Grab", paymentMethod: "GrabPay", category: "Transport", canAutoSave: true },
  },
  {
    id: "tng",
    label: "Touch 'n Go eWallet: parking",
    source: "Touch 'n Go eWallet",
    text: "Touch 'n Go eWallet: Payment of RM3.00 to Pavilion Parking successful.",
    expect: { kind: "transaction", amount: "3.00", currency: "MYR", merchant: "Pavilion Parking", paymentMethod: "Touch 'n Go eWallet", category: "Tolls & Parking", canAutoSave: true },
  },
  {
    id: "setel",
    label: "Setel: fuel payment",
    source: "Setel",
    text: "Your Setel payment of RM60.00 at PETRONAS Seksyen 7 is successful.",
    expect: { kind: "transaction", amount: "60.00", currency: "MYR", merchant: "PETRONAS Seksyen 7", paymentMethod: "Setel", category: "Fuel", canAutoSave: true },
  },
  // --- Singapore ---
  {
    id: "dbs-paynow",
    label: "DBS: PayNow transfer",
    source: "DBS Notification",
    text: "DBS: PayNow transfer to Test Hawker of S$6.50 completed on 02 Dec 2026.",
    expect: { kind: "transaction", amount: "6.50", currency: "SGD", merchant: "Test Hawker", paymentMethod: "PayNow", canAutoSave: true },
  },
  {
    id: "ocbc-card",
    label: "OCBC: card transaction",
    source: "OCBC Notification",
    text: "OCBC: SGD 42.30 spent at COLD STORAGE with card ending 1111.",
    expect: { kind: "transaction", amount: "42.30", currency: "SGD", merchant: "COLD STORAGE", paymentMethod: "Card", category: "Groceries", canAutoSave: true },
  },
  {
    id: "uob-card",
    label: "UOB: card transaction",
    source: "UOB Notification",
    text: "UOB: A transaction of SGD 18.00 was made at STARBUCKS on your card ending 2222.",
    expect: { kind: "transaction", amount: "18.00", currency: "SGD", merchant: "STARBUCKS", paymentMethod: "Card", category: "Food & Drink", canAutoSave: true },
  },
  // --- Apple Pay ---
  {
    id: "applepay",
    label: "Apple Pay purchase",
    source: "Apple Pay",
    text: "Purchase of RM1,250.00 at IKEA Damansara using Apple Pay.",
    expect: { kind: "transaction", amount: "1250.00", currency: "MYR", merchant: "IKEA Damansara", paymentMethod: "Apple Pay", category: "Shopping", canAutoSave: true },
  },
  // --- International / other currencies ---
  {
    id: "international-usd",
    label: "International USD purchase",
    source: "Card Notification",
    text: "Card purchase of USD 9.99 at NETFLIX.COM on your credit card ending 3333.",
    expect: { kind: "transaction", amount: "9.99", currency: "USD", merchant: "NETFLIX.COM", paymentMethod: "Card", category: "Entertainment", canAutoSave: true },
  },
  {
    id: "idr",
    label: "Indonesian rupiah payment",
    source: "Bank Notification",
    text: "Pembayaran Rp 50.000 paid to Warung Test.",
    expect: { kind: "transaction", amount: "50000.00", currency: "IDR", merchant: "Warung Test", canAutoSave: true },
  },
  // --- Ambiguous / incomplete ---
  {
    id: "ambiguous-dollar",
    label: "Ambiguous $ currency",
    source: "Card Notification",
    text: "You spent $15.00 at Test Shop.",
    expect: { kind: "transaction", amount: "15.00", currency: null, merchant: "Test Shop", confidence: "low", canAutoSave: false },
  },
  {
    id: "missing-amount",
    label: "Missing amount",
    source: "Bank Notification",
    text: "Your card ending 1234 was used for a purchase at Test Shop.",
    expect: { kind: "unrecognised", amount: null, currency: null, canAutoSave: false },
  },
  {
    id: "unknown-merchant",
    label: "No merchant given",
    source: "Bank Notification",
    text: "RM30.00 was debited from your account on 02/12/2026.",
    expect: { kind: "transaction", amount: "30.00", currency: "MYR", merchant: "Unknown Merchant", confidence: "medium", canAutoSave: true },
  },
  // --- Promotional ---
  {
    id: "promo-only",
    label: "Promotional message",
    source: "Bank Notification",
    text: "WIN a RM500 voucher! Claim now with promo code LUCKY. Cashback up to 10% off. T&C apply.",
    expect: { kind: "promotional", canAutoSave: false },
  },
  {
    id: "promo-with-real-debit",
    label: "Real purchase that mentions a promo",
    source: "Maybank Notification",
    text: "RM45.00 spent at Starbucks using card ending 1234. You earned 45 reward points!",
    expect: { kind: "transaction", amount: "45.00", currency: "MYR", merchant: "Starbucks", category: "Food & Drink", canAutoSave: true },
  },
  // --- Money in and wallet top-ups ---
  {
    id: "tng-topup",
    label: "Touch 'n Go eWallet: top-up from a bank",
    source: "Touch 'n Go eWallet",
    text: "You have topped up RM50.00 into your Touch 'n Go eWallet from Maybank.",
    expect: { kind: "topup", entryType: "topup", amount: "50.00", currency: "MYR", merchant: "Touch 'n Go eWallet", fromAccount: "Maybank", toAccount: "Touch 'n Go eWallet", canAutoSave: true },
  },
  {
    id: "setel-topup",
    label: "Setel: wallet top-up",
    source: "Setel",
    text: "Setel: Your top up of RM100.00 was successful.",
    expect: { kind: "topup", entryType: "topup", amount: "100.00", merchant: "Setel", toAccount: "Setel", canAutoSave: true },
  },
  {
    id: "bank-to-tng",
    label: "Bank: transfer to Touch 'n Go eWallet",
    source: "Maybank Notification",
    text: "RM30.00 transferred to Touch 'n Go eWallet successful.",
    expect: { kind: "topup", entryType: "topup", amount: "30.00", fromAccount: "Maybank", toAccount: "Touch 'n Go eWallet", canAutoSave: true },
  },
  {
    id: "money-received",
    label: "Bank: money received",
    source: "Maybank Notification",
    text: "RM250.00 received from TEST PERSON via DuitNow on 02/12/2026.",
    expect: { kind: "income", entryType: "income", amount: "250.00", currency: "MYR", merchant: "TEST PERSON", fromAccount: "TEST PERSON", toAccount: "Maybank", canAutoSave: true },
  },
  // --- Not spending ---
  {
    id: "refund",
    label: "Refund received",
    source: "Bank Notification",
    text: "RM20.00 refund credited to your account from Shopee.",
    expect: { kind: "income", entryType: "income", amount: "20.00", fromAccount: "Shopee", canAutoSave: true },
  },
  {
    id: "declined",
    label: "Declined transaction",
    source: "Bank Notification",
    text: "Your transaction of RM99.00 at Test Shop was declined.",
    expect: { kind: "not_expense", canAutoSave: false },
  },
  // --- Duplicate (same text sent twice is handled by the ingestion layer) ---
  {
    id: "duplicate-original",
    label: "Duplicate test message (send it twice)",
    source: "Maybank Notification",
    text: "RM7.00 spent at Test Cafe using card ending 1234.",
    expect: { kind: "transaction", amount: "7.00", currency: "MYR", merchant: "Test Cafe", category: "Food & Drink", canAutoSave: true },
  },
];
