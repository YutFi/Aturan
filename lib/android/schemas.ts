import { z } from "zod";
import { CATEGORIES, CURRENCIES, ENTRY_TYPES } from "@/lib/categories";
import { MAX_RAW_TEXT_CHARS, emailSchema } from "@/lib/validation";

/** Request bodies from the Android app are small. A batch of 25 notifications fits well inside this. */
export const MAX_ANDROID_BODY_BYTES = 64 * 1024;
export const MAX_BATCH_ITEMS = 25;

const shortText = (max: number) => z.string().trim().min(1).max(max);

export const deviceInfoSchema = z.object({
  install_id: z.string().regex(/^[A-Za-z0-9-]{16,64}$/),
  device_name: shortText(60).nullable().default(null),
  os_version: shortText(20).nullable().default(null),
  app_version: shortText(20).nullable().default(null),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(72),
  device: deviceInfoSchema,
});

export const refreshSchema = z.object({
  refresh_token: z.string().min(8).max(512),
  device_id: z.uuid(),
});

export const heartbeatSchema = z.object({
  notification_access: z.boolean(),
  listener_connected: z.boolean(),
  monitoring_enabled: z.boolean(),
  pending_count: z.number().int().min(0).max(100000),
  app_version: shortText(20).nullable().default(null),
});

const amountString = z
  .string()
  .trim()
  .regex(/^\d{1,10}(\.\d{1,2})?$/)
  .refine((v) => Number(v) > 0);

/** Fields a person typed in the app's review list, when Aturan could not read a payment by itself. */
export const correctionSchema = z.object({
  amount: amountString,
  currency: z.enum(CURRENCIES),
  merchant: z.string().trim().min(1).max(200),
  entry_type: z.enum(ENTRY_TYPES),
  category: z.enum(CATEGORIES).optional(),
});

export const transactionItemSchema = z.object({
  /** Made on the phone for each captured payment and reused on every retry. */
  idempotency_key: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/),
  raw_text: z.string().trim().min(1).max(MAX_RAW_TEXT_CHARS),
  /** Android package that posted the notification, e.g. com.example.bank. */
  app_package: z.string().regex(/^[A-Za-z0-9._]{1,150}$/),
  /** Name shown on the phone for that app. */
  app_name: shortText(80),
  /** When Android posted the notification. Used when the message has no date of its own. */
  posted_at: z.iso.datetime({ offset: true }),
  correction: correctionSchema.optional(),
});

export const transactionBatchSchema = z.object({
  items: z.array(transactionItemSchema).min(1).max(MAX_BATCH_ITEMS),
});

export const verifySchema = z.object({
  expense_ids: z.array(z.uuid()).min(1).max(100),
});

export type TransactionItem = z.infer<typeof transactionItemSchema>;
