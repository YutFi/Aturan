import { NextResponse, connection } from "next/server";
import { loadRulesFor } from "@/lib/api/category-rules";
import { categoriseWithRules } from "@/lib/categoriser";
import { cleanShopName } from "@/lib/shop-name";
import { clientIp, hashedKey, readJsonBody } from "@/lib/api/request";
import { readSavedInMyr } from "@/lib/fx-saved";
import { FRIENDLY, describeSaved } from "@/lib/ingest-message";
import { parseTransaction } from "@/lib/parser";
import { createAdminClient } from "@/lib/supabase/admin";
import { MAX_INGEST_BODY_BYTES, ingestPayloadSchema } from "@/lib/validation";

/**
 * POST /api/ingest
 * Receives notification text from an iOS Shortcut, parses it and saves a confirmed
 * expense. The webhook secret is the only credential; nothing from the body is
 * trusted as a user id. Raw message text is never logged or echoed back.
 *
 * Responses: success (201) · ignored_promotional_message (200) ·
 * ignored_duplicate_transaction (200) · invalid_transaction (422) · unauthorized (401),
 * plus invalid_request (400/413/415), rate_limited (429), error (500).
 */

const IP_LIMIT = { limit: 60, windowSeconds: 60 };
const BAD_SECRET_LIMIT = { limit: 10, windowSeconds: 600 };
const USER_LIMIT = { limit: 120, windowSeconds: 60 };

function reply(status: string, httpStatus: number, extra: Record<string, unknown> = {}, headers?: HeadersInit) {
  return NextResponse.json({ status, ...extra }, { status: httpStatus, headers: { "Cache-Control": "no-store", ...headers } });
}

export async function POST(request: Request) {
  await connection();

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    console.error("[ingest] server is not configured");
    return reply("error", 500, { message: FRIENDLY.broken });
  }

  const ip = clientIp(request);
  const ipKey = hashedKey("ingest-ip", ip);
  const badSecretKey = hashedKey("ingest-bad-secret", ip);

  try {
    // 1. Rate limits that apply before any secret is checked.
    const [ipOk, notLocked] = await Promise.all([
      admin.rpc("rate_limit_hit", { p_key: ipKey, p_limit: IP_LIMIT.limit, p_window_seconds: IP_LIMIT.windowSeconds }),
      admin.rpc("rate_limit_hit", { p_key: badSecretKey, p_limit: BAD_SECRET_LIMIT.limit, p_window_seconds: BAD_SECRET_LIMIT.windowSeconds, p_increment: false }),
    ]);
    if (ipOk.error || notLocked.error) throw ipOk.error ?? notLocked.error;
    if (!ipOk.data || !notLocked.data) {
      return reply("rate_limited", 429, { message: FRIENDLY.tooMany }, { "Retry-After": "60" });
    }

    // 2. Content type, size and JSON.
    const body = await readJsonBody(request, MAX_INGEST_BODY_BYTES);
    if (!body.ok) {
      const detail = {
        bad_content_type: "Send the request with Content-Type: application/json.",
        payload_too_large: "The request body is too large.",
        invalid_json: "The request body is not valid JSON.",
      }[body.code];
      return reply("invalid_request", body.status, { message: FRIENDLY.badRequest, detail });
    }

    // 3. Shape.
    const parsedBody = ingestPayloadSchema.safeParse(body.json);
    if (!parsedBody.success) {
      return reply("invalid_request", 400, {
        message: FRIENDLY.badRequest,
        detail: "Send JSON with webhook_secret, raw_text and source.",
        fields: [...new Set(parsedBody.error.issues.map((i) => String(i.path[0] ?? "body")))],
      });
    }
    const { webhook_secret, raw_text, source } = parsedBody.data;

    // 4. Authenticate. Secrets are looked up by SHA-256 hash, so comparison happens on
    //    hashes of high-entropy secrets rather than on the secret itself.
    const resolved = await admin.rpc("resolve_webhook_secret", { p_secret: webhook_secret });
    if (resolved.error) throw resolved.error;
    const userId = resolved.data as string | null;
    if (!userId) {
      await admin.rpc("rate_limit_hit", { p_key: badSecretKey, p_limit: BAD_SECRET_LIMIT.limit, p_window_seconds: BAD_SECRET_LIMIT.windowSeconds });
      return reply("unauthorized", 401, { message: FRIENDLY.unauthorized });
    }

    // 5. Per-user limit.
    const userOk = await admin.rpc("rate_limit_hit", {
      p_key: `ingest-user:${userId}`, p_limit: USER_LIMIT.limit, p_window_seconds: USER_LIMIT.windowSeconds,
    });
    if (userOk.error) throw userOk.error;
    if (!userOk.data) {
      return reply("rate_limited", 429, { message: FRIENDLY.tooMany }, { "Retry-After": "60" });
    }

    // 6. Parse (time zone from the user's profile).
    const profile = await admin.from("profiles").select("timezone").eq("id", userId).maybeSingle();
    const timeZone = profile.data?.timezone ?? "Asia/Kuala_Lumpur";
    const parsed = parseTransaction(raw_text, { source, timeZone });
    // Spending takes the category the person taught Aturan for this shop, if any.
    if (parsed.entryType === "expense" && parsed.merchantFound) {
      parsed.category = categoriseWithRules(await loadRulesFor(admin, userId), parsed.merchant, parsed.category);
    }

    if (parsed.kind === "promotional") {
      return reply("ignored_promotional_message", 200, { message: FRIENDLY.promotional });
    }
    if (!parsed.canAutoSave || !parsed.amount || !parsed.currency) {
      return reply("invalid_transaction", 422, {
        message: FRIENDLY.unreadable,
        reasons: parsed.warnings,
        confidence: parsed.confidence,
      });
    }

    // 7. Transaction time: the one in the message, unless it is absurdly far in the future.
    const now = Date.now();
    const parsedTime = parsed.transactionDate ? Date.parse(parsed.transactionDate) : NaN;
    const useParsed = Number.isFinite(parsedTime) && parsedTime <= now + 24 * 3600 * 1000;
    const transactionDate = new Date(useParsed ? parsedTime : now).toISOString();

    // 8. Duplicate-safe insert.
    const saved = await admin.rpc("ingest_expense", {
      p_user_id: userId,
      p_amount: parsed.amount,
      p_currency: parsed.currency,
      p_merchant: parsed.merchant,
      p_category: parsed.category,
      p_payment_method: parsed.paymentMethod,
      p_raw_text: raw_text,
      p_source: source,
      p_transaction_date: transactionDate,
      p_entry_type: parsed.entryType,
      p_from_account: parsed.fromAccount,
      p_to_account: parsed.toAccount,
    });
    if (saved.error) throw saved.error;
    const row = (saved.data as Array<{ result_status: string; expense_id: string }> | null)?.[0];
    if (!row) throw new Error("ingest_expense returned no row");

    if (row.result_status === "duplicate") {
      return reply("ignored_duplicate_transaction", 200, { message: FRIENDLY.duplicate, id: row.expense_id });
    }
    // A payment in another currency is converted to ringgit by the database; say what was entered.
    const inMyr = parsed.currency === "MYR" ? null : await readSavedInMyr(admin, row.expense_id);
    const savedAmount = inMyr?.amount ?? parsed.amount;
    const savedCurrency = inMyr?.currency ?? parsed.currency;
    const original = inMyr?.originalAmount && inMyr.originalCurrency ? { amount: inMyr.originalAmount, currency: inMyr.originalCurrency } : null;
    return reply("success", 201, {
      message: describeSaved({
        entryType: parsed.entryType,
        amount: savedAmount,
        currency: savedCurrency,
        original,
        merchant: cleanShopName(parsed.merchant),
        category: parsed.category,
        fromAccount: parsed.fromAccount,
        toAccount: parsed.toAccount,
      }),
      id: row.expense_id,
      expense: {
        amount: savedAmount,
        currency: savedCurrency,
        original_amount: original?.amount ?? null,
        original_currency: original?.currency ?? null,
        merchant: parsed.merchant,
        category: parsed.category,
        payment_method: parsed.paymentMethod,
        entry_type: parsed.entryType,
        from_account: parsed.fromAccount,
        to_account: parsed.toAccount,
        transaction_date: transactionDate,
      },
      confidence: parsed.confidence,
      warnings: parsed.warnings,
    });
  } catch (error) {
    // Log the error type only. Never log the request, secret or message text.
    const name = error instanceof Error ? error.name : typeof error;
    const code = typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : "";
    // A call that never reached the database has no code. Its message is a short network or
    // header problem such as "fetch failed", never request data, so it is safe to log.
    const detail = !code && typeof error === "object" && error && "message" in error ? ` ${String((error as { message: unknown }).message).slice(0, 120)}` : "";
    console.error(`[ingest] failed: ${name} ${code}${detail}`.trim());
    return reply("error", 500, { message: FRIENDLY.broken });
  }
}

async function methodNotAllowed() {
  await connection();
  return reply("method_not_allowed", 405, { message: "Use POST." }, { Allow: "POST" });
}

export const GET = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
