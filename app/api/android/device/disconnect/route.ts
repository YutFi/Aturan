import { connection } from "next/server";
import { authenticateDevice } from "@/lib/android/auth";
import { logFailure, reply, serverError } from "@/lib/android/http";

/**
 * POST /api/android/device/disconnect
 * Disconnects this phone: it can no longer upload or refresh, and its Supabase session is
 * signed out. Payments already saved stay in the person's Aturan account.
 */
export async function POST(request: Request) {
  await connection();
  try {
    const auth = await authenticateDevice(request);
    if (!auth.ok) return auth.response;
    const { ctx } = auth;
    const saved = await ctx.admin
      .from("android_devices")
      .update({ revoked_at: new Date().toISOString(), listener_connected: false, monitoring_enabled: false, pending_count: 0 })
      .eq("id", ctx.deviceId)
      .eq("user_id", ctx.userId);
    if (saved.error) throw saved.error;
    await ctx.admin.auth.admin.signOut(ctx.accessToken, "local").catch(() => undefined);
    return reply("success", 200, { message: "This phone is disconnected from Aturan." });
  } catch (error) {
    logFailure("disconnect", error);
    return serverError();
  }
}
