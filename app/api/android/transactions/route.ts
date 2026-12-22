import { connection } from "next/server";
import { loadRulesFor } from "@/lib/api/category-rules";
import { readJsonBody } from "@/lib/api/request";
import { categoriseWithRules, type CategoryRule } from "@/lib/categoriser";
import { cleanShopName } from "@/lib/shop-name";
import { authenticateDevice, type DeviceContext } from "@/lib/android/auth";
import { BODY_MESSAGES, fieldsOf, logFailure, rateLimited, reply, serverError } from "@/lib/android/http";
import { MAX_ANDROID_BODY_BYTES, transactionBatchSchema, type TransactionItem } from "@/lib/android/schemas";
import { looksSensitive } from "@/lib/android/sensitive";
import { readSavedInMyr } from "@/lib/fx-saved";
import { describeSaved } from "@/lib/ingest-message";
import { parseTransaction } from "@/lib/parser";

/**
 * POST /api/android/transactions
 * Uploads payment notifications captured by the Android app (up to 25 at a time). The phone has
 * already dropped everything that isn't a payment; the server parses each one again with the
 * same parser as the iPhone Shortcut and saves only what it reads with confidence.
 *
 * Each item gets its own result:
 *   created · duplicate (already in Aturan) · needs_review (the person should check it in the app)
 *   ignored (promotional, failed or not a payment) · rejected_sensitive (looked like a one-time code)
 *   invalid (bad date)
 * Every item carries an idempotency key, so retrying a batch never saves anything twice.
 * Notification text is never logged or echoed back.
 */

const USER_LIMIT = { limit: 20, windowSeconds: 60 };
const MAX_AGE_MS = 60 * 24 * 3600 * 1000;
const MAX_FUTURE_MS = 24 * 3600 * 1000;

type ItemResult = {
  idempotency_key: string;
  status: "created" | "duplicate" | "needs_review" | "ignored" | "rejected_sensitive" | "invalid";
  replayed?: boolean;
  expense_id?: string;
  message?: string;
  reasons?: string[];
  suggestion?: Record<string, unknown>;
};

class DeviceRevoked extends Error {}

async function handleItem(ctx: DeviceContext, item: TransactionItem, timeZone: string, now: number, rules: CategoryRule[]): Promise<ItemResult> {
  const key = item.idempotency_key;

  if (looksSensitive(item.raw_text)) {
    return { idempotency_key: key, status: "rejected_sensitive", message: "Looks like a one-time code or password. Not saved." };
  }

  const postedAt = Date.parse(item.posted_at);
  if (postedAt > now + MAX_FUTURE_MS || postedAt < now - MAX_AGE_MS) {
    return { idempotency_key: key, status: "invalid", message: "The notification time is too far from now." };
  }

  const parsed = parseTransaction(item.raw_text, { source: item.app_name, timeZone });
  // Spending takes the category the person taught Aturan for this shop, if any.
  if (parsed.entryType === "expense" && parsed.merchantFound) {
    parsed.category = categoriseWithRules(rules, parsed.merchant, parsed.category);
  }
  const fix = item.correction;

  if (!fix) {
    if (parsed.kind === "promotional" || parsed.kind === "not_expense") {
      return { idempotency_key: key, status: "ignored", message: parsed.kind === "promotional" ? "Promotional message." : "Not a completed payment." };
    }
    if (!parsed.canAutoSave || !parsed.amount || !parsed.currency) {
      return {
        idempotency_key: key,
        status: "needs_review",
        message: "Aturan isn't sure about this one. Check it in the app.",
        reasons: parsed.warnings,
        suggestion: {
          amount: parsed.amount,
          currency: parsed.currency,
          merchant: parsed.merchantFound ? parsed.merchant : null,
          entry_type: parsed.entryType,
          category: parsed.category,
          confidence: parsed.confidence,
        },
      };
    }
  }

  const amount = fix?.amount ?? parsed.amount!;
  const currency = fix?.currency ?? parsed.currency!;
  const merchant = fix?.merchant ?? parsed.merchant;
  const entryType = fix?.entry_type ?? parsed.entryType;
  const sameType = entryType === parsed.entryType;

  const parsedTime = parsed.transactionDate ? Date.parse(parsed.transactionDate) : NaN;
  const when = Number.isFinite(parsedTime) && parsedTime <= now + MAX_FUTURE_MS ? parsedTime : postedAt;

  const saved = await ctx.admin.rpc("android_ingest", {
    p_user_id: ctx.userId,
    p_device_id: ctx.deviceId,
    p_idempotency_key: key,
    p_amount: Number(amount).toFixed(2),
    p_currency: currency,
    p_merchant: merchant,
    p_category: fix?.category ?? parsed.category,
    p_payment_method: parsed.paymentMethod,
    p_raw_text: item.raw_text,
    p_source: `Android · ${item.app_name}`.slice(0, 100),
    p_transaction_date: new Date(when).toISOString(),
    p_entry_type: entryType,
    p_from_account: sameType ? parsed.fromAccount : null,
    p_to_account: sameType ? parsed.toAccount : null,
  });
  if (saved.error) {
    if ((saved.error as { code?: string }).code === "42501") throw new DeviceRevoked();
    throw saved.error;
  }
  const row = (saved.data as Array<{ result_status: string; expense_id: string }> | null)?.[0];
  if (!row) throw new Error("android_ingest returned no row");

  const inMyr = row.result_status === "created" && currency !== "MYR" ? await readSavedInMyr(ctx.admin, row.expense_id) : null;
  const replayed = row.result_status.startsWith("replayed_");
  const status = row.result_status.replace(/^replayed_/, "") as "created" | "duplicate";
  return {
    idempotency_key: key,
    status,
    replayed,
    expense_id: row.expense_id,
    message:
      status === "duplicate"
        ? "Already in Aturan."
        : describeSaved({
            entryType, amount: inMyr?.amount ?? Number(amount).toFixed(2), currency: inMyr?.currency ?? currency, merchant: cleanShopName(merchant),
            original: inMyr?.originalAmount && inMyr.originalCurrency ? { amount: inMyr.originalAmount, currency: inMyr.originalCurrency } : null,
            category: fix?.category ?? parsed.category,
            fromAccount: sameType ? parsed.fromAccount : null,
            toAccount: sameType ? parsed.toAccount : null,
          }),
  };
}

export async function POST(request: Request) {
  await connection();
  try {
    const auth = await authenticateDevice(request);
    if (!auth.ok) return auth.response;
    const { ctx } = auth;

    const ok = await ctx.admin.rpc("rate_limit_hit", {
      p_key: `android-tx-user:${ctx.userId}`, p_limit: USER_LIMIT.limit, p_window_seconds: USER_LIMIT.windowSeconds,
    });
    if (ok.error) throw ok.error;
    if (!ok.data) return rateLimited();

    const body = await readJsonBody(request, MAX_ANDROID_BODY_BYTES);
    if (!body.ok) return reply("invalid_request", body.status, { message: BODY_MESSAGES[body.code] });
    const parsed = transactionBatchSchema.safeParse(body.json);
    if (!parsed.success) {
      return reply("invalid_request", 400, { message: "Send { items: [...] } with 1 to 25 notifications.", fields: fieldsOf(parsed.error.issues) });
    }
    const keys = parsed.data.items.map((i) => i.idempotency_key);
    if (new Set(keys).size !== keys.length) {
      return reply("invalid_request", 400, { message: "Each item needs its own idempotency_key." });
    }

    const profile = await ctx.admin.from("profiles").select("timezone").eq("id", ctx.userId).maybeSingle();
    const timeZone = profile.data?.timezone ?? "Asia/Kuala_Lumpur";
    const now = Date.now();

    const rules = await loadRulesFor(ctx.admin, ctx.userId);
    const results: ItemResult[] = [];
    for (const item of parsed.data.items) {
      results.push(await handleItem(ctx, item, timeZone, now, rules));
    }
    return reply("success", 200, { results });
  } catch (error) {
    if (error instanceof DeviceRevoked) {
      return reply("device_disconnected", 401, { message: "This phone was disconnected from Aturan. Sign in again." });
    }
    logFailure("transactions", error);
    return serverError("Could not save right now. The app will try again.");
  }
}
