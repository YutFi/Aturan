import { connection } from "next/server";
import { clientIp, hashedKey, readJsonBody } from "@/lib/api/request";
import { createAuthClient } from "@/lib/android/auth";
import { BODY_MESSAGES, logFailure, rateLimited, reply, serverError } from "@/lib/android/http";
import { MAX_ANDROID_BODY_BYTES, refreshSchema } from "@/lib/android/schemas";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * POST /api/android/auth/refresh
 * Swaps a refresh token for a new access token. Supabase rotates the refresh token, so the app
 * must store the new one. Fails if the phone was disconnected.
 */

const IP_LIMIT = { limit: 60, windowSeconds: 600 };

export async function POST(request: Request) {
  await connection();
  try {
    const admin = createAdminClient();
    const ipOk = await admin.rpc("rate_limit_hit", {
      p_key: hashedKey("android-refresh-ip", clientIp(request)), p_limit: IP_LIMIT.limit, p_window_seconds: IP_LIMIT.windowSeconds,
    });
    if (ipOk.error) throw ipOk.error;
    if (!ipOk.data) return rateLimited();

    const body = await readJsonBody(request, MAX_ANDROID_BODY_BYTES);
    if (!body.ok) return reply("invalid_request", body.status, { message: BODY_MESSAGES[body.code] });
    const parsed = refreshSchema.safeParse(body.json);
    if (!parsed.success) return reply("invalid_request", 400, { message: "Send refresh_token and device_id." });

    const auth = createAuthClient();
    const { data, error } = await auth.auth.refreshSession({ refresh_token: parsed.data.refresh_token });
    if (error || !data.session || !data.user) {
      if (error && error.status && error.status >= 500) throw error;
      return reply("unauthorized", 401, { message: "Your session has ended. Sign in again." });
    }

    const device = await admin
      .from("android_devices")
      .select("id, revoked_at")
      .eq("id", parsed.data.device_id)
      .eq("user_id", data.user.id)
      .maybeSingle();
    if (device.error) throw device.error;
    if (!device.data || device.data.revoked_at) {
      // End the session we just made so a disconnected phone can't keep refreshing.
      await admin.auth.admin.signOut(data.session.access_token, "local").catch(() => undefined);
      return reply("device_disconnected", 401, { message: "This phone was disconnected from Aturan. Sign in again." });
    }

    return reply("success", 200, {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      expires_at: data.session.expires_at,
    });
  } catch (error) {
    logFailure("refresh", error);
    return serverError();
  }
}
