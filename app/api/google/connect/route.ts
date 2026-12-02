import { NextResponse, connection, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { buildAuthUrl, getGoogleConfig } from "@/lib/drive/google";
import { OAUTH_COOKIE, newOAuthState } from "@/lib/drive/oauth-state";

/**
 * Starts "Connect Google Drive". The person signs in to THEIR OWN Google account and approves the
 * single `drive.file` permission (plus email, to show which account is linked). Nothing is stored
 * until they come back through /api/google/callback.
 */
export async function GET(request: NextRequest) {
  await connection();
  const user = await requireUser();
  const origin = request.nextUrl.origin;
  const cfg = getGoogleConfig();
  if (!cfg || !process.env.TOKEN_ENCRYPTION_KEY) {
    return NextResponse.redirect(new URL("/settings?drive=not_configured", origin));
  }

  const { state, challenge, cookie, maxAge } = newOAuthState(user.id);
  const url = buildAuthUrl({ clientId: cfg.clientId, redirectUri: `${origin}/api/google/callback`, state, codeChallenge: challenge });
  const res = NextResponse.redirect(url);
  res.cookies.set(OAUTH_COOKIE, cookie, { httpOnly: true, secure: origin.startsWith("https:"), sameSite: "lax", path: "/api/google", maxAge });
  res.headers.set("Cache-Control", "no-store");
  return res;
}
