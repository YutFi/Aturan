import { connection } from "next/server";
import { readJsonBody } from "@/lib/api/request";
import { authenticateDevice } from "@/lib/android/auth";
import { BODY_MESSAGES, logFailure, reply, serverError } from "@/lib/android/http";
import { MAX_ANDROID_BODY_BYTES, verifySchema } from "@/lib/android/schemas";

/**
 * POST /api/android/transactions/verify
 * Tells the app which of its synced payments are still in Aturan (the person may have edited
 * or deleted them on the web). Returns only ids that belong to the signed-in person.
 */
export async function POST(request: Request) {
  await connection();
  try {
    const auth = await authenticateDevice(request);
    if (!auth.ok) return auth.response;
    const { ctx } = auth;
    const body = await readJsonBody(request, MAX_ANDROID_BODY_BYTES);
    if (!body.ok) return reply("invalid_request", body.status, { message: BODY_MESSAGES[body.code] });
    const parsed = verifySchema.safeParse(body.json);
    if (!parsed.success) return reply("invalid_request", 400, { message: "Send expense_ids (1 to 100)." });

    const rows = await ctx.admin
      .from("expenses")
      .select("id")
      .eq("user_id", ctx.userId)
      .in("id", parsed.data.expense_ids);
    if (rows.error) throw rows.error;
    return reply("success", 200, { existing: (rows.data ?? []).map((r: { id: string }) => r.id) });
  } catch (error) {
    logFailure("verify", error);
    return serverError();
  }
}
