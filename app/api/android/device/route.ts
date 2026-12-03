import { connection } from "next/server";
import { readJsonBody } from "@/lib/api/request";
import { authenticateDevice, type DeviceContext } from "@/lib/android/auth";
import { BODY_MESSAGES, logFailure, rateLimited, reply, serverError } from "@/lib/android/http";
import { MAX_ANDROID_BODY_BYTES, heartbeatSchema } from "@/lib/android/schemas";

/**
 * GET  /api/android/device  Connection status for the app's dashboard.
 * POST /api/android/device  Heartbeat: the app reports Notification Access, listener and
 *                           monitoring state, so the web wizard can verify the connection.
 */

const HEARTBEAT_LIMIT = { limit: 30, windowSeconds: 60 };

async function status(ctx: DeviceContext) {
  const row = await ctx.admin
    .from("android_devices")
    .select("id, device_name, app_version, notification_access, listener_connected, monitoring_enabled, pending_count, synced_count, last_seen_at, last_sync_at")
    .eq("id", ctx.deviceId)
    .maybeSingle();
  if (row.error) throw row.error;
  return reply("success", 200, {
    account: { email: ctx.email, display_name: ctx.displayName },
    device: row.data,
    server_time: new Date().toISOString(),
  });
}

export async function GET(request: Request) {
  await connection();
  try {
    const auth = await authenticateDevice(request);
    if (!auth.ok) return auth.response;
    return await status(auth.ctx);
  } catch (error) {
    logFailure("device status", error);
    return serverError();
  }
}

export async function POST(request: Request) {
  await connection();
  try {
    const auth = await authenticateDevice(request);
    if (!auth.ok) return auth.response;
    const { ctx } = auth;

    const ok = await ctx.admin.rpc("rate_limit_hit", {
      p_key: `android-heartbeat:${ctx.deviceId}`, p_limit: HEARTBEAT_LIMIT.limit, p_window_seconds: HEARTBEAT_LIMIT.windowSeconds,
    });
    if (ok.error) throw ok.error;
    if (!ok.data) return rateLimited();

    const body = await readJsonBody(request, MAX_ANDROID_BODY_BYTES);
    if (!body.ok) return reply("invalid_request", body.status, { message: BODY_MESSAGES[body.code] });
    const parsed = heartbeatSchema.safeParse(body.json);
    if (!parsed.success) return reply("invalid_request", 400, { message: "Send the monitoring state." });

    const update: Record<string, unknown> = {
      notification_access: parsed.data.notification_access,
      listener_connected: parsed.data.listener_connected,
      monitoring_enabled: parsed.data.monitoring_enabled,
      pending_count: parsed.data.pending_count,
      last_seen_at: new Date().toISOString(),
    };
    if (parsed.data.app_version) update.app_version = parsed.data.app_version;
    const saved = await ctx.admin.from("android_devices").update(update).eq("id", ctx.deviceId).eq("user_id", ctx.userId);
    if (saved.error) throw saved.error;
    return await status(ctx);
  } catch (error) {
    logFailure("heartbeat", error);
    return serverError();
  }
}
