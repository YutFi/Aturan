import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { requirePublicSupabaseEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { reply } from "./http";

/**
 * Supabase Auth client with the public key, used only to sign in and refresh on behalf of the
 * Android app. Nothing is stored on the server: the session goes straight back to the phone.
 */
export function createAuthClient(): SupabaseClient {
  const { url, key } = requirePublicSupabaseEnv();
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export type DeviceContext = {
  admin: SupabaseClient;
  userId: string;
  email: string | null;
  displayName: string | null;
  deviceId: string;
  accessToken: string;
};

export type AuthOutcome = { ok: true; ctx: DeviceContext } | { ok: false; response: Response };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Checks "Authorization: Bearer <access token>" and "X-Aturan-Device: <device id>".
 * The token is checked by Supabase Auth (so a signed-out or expired session fails), and the
 * phone must be one of this person's connected devices.
 */
export async function authenticateDevice(request: Request): Promise<AuthOutcome> {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+([A-Za-z0-9._-]{20,4096})$/.exec(header.trim());
  const deviceId = request.headers.get("x-aturan-device")?.trim() ?? "";
  if (!match) {
    return { ok: false, response: reply("unauthorized", 401, { message: "Sign in again." }) };
  }
  if (!UUID.test(deviceId)) {
    return { ok: false, response: reply("invalid_request", 400, { message: "Missing X-Aturan-Device header." }) };
  }
  const admin = createAdminClient();
  const accessToken = match[1];
  const { data, error } = await admin.auth.getUser(accessToken);
  if (error || !data.user) {
    return { ok: false, response: reply("unauthorized", 401, { message: "Your session has expired. Sign in again." }) };
  }
  const device = await admin
    .from("android_devices")
    .select("id, revoked_at")
    .eq("id", deviceId)
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (device.error) throw device.error;
  if (!device.data || device.data.revoked_at) {
    return { ok: false, response: reply("device_disconnected", 401, { message: "This phone was disconnected from Aturan. Sign in again." }) };
  }
  const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
  const rawName = meta.display_name ?? meta.name ?? meta.full_name;
  return {
    ok: true,
    ctx: {
      admin,
      userId: data.user.id,
      email: data.user.email ?? null,
      displayName: typeof rawName === "string" && rawName.trim() ? rawName.trim().slice(0, 40) : null,
      deviceId,
      accessToken,
    },
  };
}
