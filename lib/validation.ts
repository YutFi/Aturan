import { z } from "zod";

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Enter your email address.")
  .max(254, "That email address is too long.")
  .pipe(z.email("Enter a valid email address."));

export const passwordSchema = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(72, "Use at most 72 characters.");

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password."),
});

export const signUpSchema = z
  .object({
    name: z.string().trim().max(40).optional().default(""),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const resetRequestSchema = z.object({ email: emailSchema });

export const newPasswordSchema = z
  .object({ password: passwordSchema, confirmPassword: z.string() })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export type FieldErrors = Partial<Record<string, string>>;

/** First error message per field, for showing next to inputs. */
export function fieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}

/** Only allow same-site relative redirects such as "/dashboard". */
export function safeNextPath(value: unknown, fallback = "/dashboard"): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  if (/[\r\n]/.test(value)) return fallback;
  return value;
}

// ---------------------------------------------------------------------------
// Transaction ingestion and expense forms
// ---------------------------------------------------------------------------

import { CATEGORIES, CURRENCIES, ENTRY_TYPES, PAYMENT_METHODS } from "@/lib/categories";

/** Largest request body the ingestion API reads, in bytes. A notification is a few hundred bytes. */
export const MAX_INGEST_BODY_BYTES = 8 * 1024;
export const MAX_RAW_TEXT_CHARS = 2000;

export const ingestPayloadSchema = z.object({
  webhook_secret: z.string().trim().min(8).max(200),
  raw_text: z.string().trim().min(1).max(MAX_RAW_TEXT_CHARS),
  source: z.string().trim().min(1).max(100).default("iOS Shortcut"),
});
export type IngestPayload = z.infer<typeof ingestPayloadSchema>;

export const parserTestPayloadSchema = z.object({
  raw_text: z.string().trim().min(1, "Paste a message to test.").max(MAX_RAW_TEXT_CHARS),
  source: z.string().trim().max(100).default(""),
});

const amountString = z
  .string()
  .trim()
  .regex(/^\d{1,10}(\.\d{1,2})?$/, "Enter an amount like 12.50.")
  .refine((v) => Number(v) > 0, "Amount must be more than zero.");

/** An expense as confirmed or corrected by a person (used before saving a parser preview). */
export const confirmedExpenseSchema = z.object({
  amount: amountString,
  currency: z.enum(CURRENCIES, { error: "Choose a currency." }),
  merchant: z.string().trim().min(1, "Enter a merchant.").max(200),
  category: z.enum(CATEGORIES),
  paymentMethod: z.enum(PAYMENT_METHODS).nullable(),
  entryType: z.enum(ENTRY_TYPES).default("expense"),
  fromAccount: z.string().trim().max(100).nullable().default(null),
  toAccount: z.string().trim().max(100).nullable().default(null),
  transactionDate: z.iso.datetime({ offset: true, error: "Enter a valid date and time." }),
});
export type ConfirmedExpense = z.infer<typeof confirmedExpenseSchema>;

// ---------------------------------------------------------------------------
// Budgets and settings
// ---------------------------------------------------------------------------

export const BUDGET_CATEGORIES = ["Overall", ...CATEGORIES] as const;

export const budgetInputSchema = z.object({
  category: z.enum(BUDGET_CATEGORIES, { error: "Choose a category." }),
  currency: z.enum(CURRENCIES, { error: "Choose a currency." }),
  amount: amountString,
});

// ---------------------------------------------------------------------------
// Recurring bills
// ---------------------------------------------------------------------------

export const billInputSchema = z.object({
  name: z.string().trim().min(1, "Give the bill a name, like Unifi or Netflix.").max(80, "Use a shorter name."),
  amount: amountString,
  currency: z.enum(CURRENCIES, { error: "Choose a currency." }),
  category: z.enum(CATEGORIES, { error: "Choose a category." }),
  frequency: z.enum(["weekly", "monthly", "yearly"], { error: "Choose how often you pay." }),
  next_due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the next date it's due.")
    .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), "Pick the next date it's due."),
  remind_days: z.coerce.number().int().min(0).max(14).default(3),
});
export type BillInput = z.infer<typeof billInputSchema>;

export const profileInputSchema = z.object({
  default_currency: z.enum(CURRENCIES, { error: "Choose a currency." }),
  timezone: z.string().trim().min(1).max(64),
});
