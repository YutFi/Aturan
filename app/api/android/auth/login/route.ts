import { connection } from "next/server";
import { clientIp, hashedKey, readJsonBody } from "@/lib/api/request";
import { createAuthClient } from "@/lib/android/auth";
import { BODY_MESSAGES, fieldsOf, logFailure, rateLimited, reply, serverError } from "@/lib/android/http";
import { MAX_ANDROID_BODY_BYTES, loginSchema } from "@/lib/android/schemas";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * POST /api/android/auth/login
 * Signs the Android app in with the person's normal Aturan email and password, registers the
 * phone, and returns a short-lived access token plus a refresh token. The password is passed
 * straight to Supabase Auth and never stored or logged.
 */

const IP_LIMIT = { limit: 20, windowSeconds: 600 };
const EMAIL_LIMIT = { limit: 8, windowSeconds: 600 };

export async function POST(request: Request) {
  await connection();
  try {
    const admin = createAdminClient();
    const ipOk = await admin.rpc("rate_limit_hit", {
      p_key: hashedKey("android-login-ip", clientIp(request)), p_limit: IP_LIMIT.limit, p_window_seconds: IP_LIMIT.windowSeconds,
    });
    if (ipOk.error) throw ipOk.error;
    if (!ipOk.data) return rateLimited();

    const body = await readJsonBody(request, MAX_ANDROID_BODY_BYTES);
    if (!body.ok) return reply("invalid_request", body.status, { message: BODY_MESSAGES[body.code] });
    const parsed = loginSchema.safeParse(body.json);
    if (!parsed.success) {
      return reply("invalid_request", 400, { message: "Enter your email and password.", fields: fieldsOf(parsed.error.issues) });
    }
    const { email, password, device } = parsed.data;

    const emailOk = await admin.rpc("rate_limit_hit", {
      p_key: hashedKey("android-login-email", email), p_limit: EMAIL_LIMIT.limit, p_window_seconds: EMAIL_LIMIT.windowSeconds,
    });
    if (emailOk.error) throw emailOk.error;
    if (!emailOk.data) return rateLimited();

    const auth = createAuthClient();
    const { data, error } = await auth.auth.signInWithPassword({ email, password });
    if (error || !data.session || !data.user) {
      const code = (error as { code?: string } | null)?.code;
      if (code === "email_not_confirmed") {
        return reply("email_not_confirmed", 403, { message: "Confirm your email first. Check your inbox for the link from Aturan." });
      }
      if (error && error.status && error.status >= 500) throw error;
      return reply("invalid_credentials", 401, { message: "That email and password don't match an Aturan account." });
    }

    const registered = await admin.rpc("android_register_device", {
      p_user_id: data.user.id,
      p_install_id: device.install_id,
      p_device_name: device.device_name,
      p_os_version: device.os_version,
      p_app_version: device.app_version,
    });
    if (registered.error) throw registered.error;

    const meta = (data.user.user_metadata ?? {}) as { display_name?: unknown };
    return reply("success", 200, {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      expires_at: data.session.expires_at,
      device_id: registered.data,
      account: {
        email: data.user.email ?? email,
        display_name: typeof meta.display_name === "string" ? meta.display_name.slice(0, 40) : null,
      },
    });
  } catch (error) {
    logFailure("login", error);
    return serverError("Aturan can't sign you in right now. Try again in a minute.");
  }
}
