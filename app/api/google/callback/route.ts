import { NextResponse, connection, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { encryptSecret } from "@/lib/drive/crypto";
import { exchangeCode, getGoogleConfig, hasDriveScope } from "@/lib/drive/google";
import { OAUTH_COOKIE, checkOAuthState } from "@/lib/drive/oauth-state";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Google sends the person back here. The refresh token is encrypted on the server and stored where
 * the browser can never read it. The browser only ever sees a redirect to Settings.
 */
export async function GET(request: NextRequest) {
  await connection();
  const user = await requireUser();
  const { searchParams, origin } = request.nextUrl;

  const done = (result: string) => {
    const res = NextResponse.redirect(new URL(`/settings?drive=${result}`, origin));
    res.cookies.set(OAUTH_COOKIE, "", { path: "/api/google", maxAge: 0 });
    res.headers.set("Cache-Control", "no-store");
    return res;
  };

  if (searchParams.get("error")) return done("denied");

  let verifier: string | null = null;
  try {
    verifier = checkOAuthState(request.cookies.get(OAUTH_COOKIE)?.value, searchParams.get("state"), user.id);
  } catch {
    verifier = null;
  }
  const code = searchParams.get("code");
  const cfg = getGoogleConfig();
  if (!verifier || !code || !cfg) return done("failed");

  try {
    const tokens = await exchangeCode(cfg, { code, redirectUri: `${origin}/api/google/callback`, codeVerifier: verifier });
    // Google lets people untick individual permissions. Without Drive access there is nothing to do.
    if (!hasDriveScope(tokens.scope)) return done("scope");
    const { error } = await createAdminClient().rpc("save_google_connection", {
      p_user_id: user.id,
      p_refresh_token_enc: encryptSecret(tokens.refreshToken),
      p_email: tokens.email,
      p_scope: tokens.scope,
    });
    if (error) throw error;
  } catch (e) {
    console.error(`[google] connect failed: ${e instanceof Error ? e.name : typeof e}`);
    return done("failed");
  }
  return done("connected");
}
