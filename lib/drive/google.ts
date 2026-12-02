/**
 * Google OAuth 2.0 (authorization-code flow with PKCE) using plain fetch, so no extra
 * packages are needed. Scopes are the minimum: `drive.file` (only files Aturan itself creates)
 * plus `openid email` so the Settings page can show which Google account is connected.
 */
export const GOOGLE_SCOPES = ["openid", "email", "https://www.googleapis.com/auth/drive.file"] as const;
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";

export type Fetch = typeof fetch;

export type GoogleConfig = { clientId: string; clientSecret: string };

export function getGoogleConfig(env: Record<string, string | undefined> = process.env): GoogleConfig | null {
  const clientId = env.GOOGLE_CLIENT_ID;
  const clientSecret = env.GOOGLE_CLIENT_SECRET;
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function buildAuthUrl(o: { clientId: string; redirectUri: string; state: string; codeChallenge: string }): string {
  const p = new URLSearchParams({
    client_id: o.clientId,
    redirect_uri: o.redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPES.join(" "),
    access_type: "offline",           // ask for a refresh token
    prompt: "consent",                // always re-issue it, even when reconnecting
    include_granted_scopes: "false",  // never widen scope beyond what is listed
    state: o.state,
    code_challenge: o.codeChallenge,
    code_challenge_method: "S256",
  });
  return `${AUTH_URL}?${p.toString()}`;
}

/** Thrown when Google says the stored grant no longer works (revoked, expired, deleted). */
export class GrantRevokedError extends Error {
  constructor(message = "Google access was revoked or expired.") {
    super(message);
    this.name = "GrantRevokedError";
  }
}

async function tokenRequest(body: Record<string, string>, f: Fetch) {
  const res = await f(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { res, json };
}

export type CodeExchange = { refreshToken: string; accessToken: string; scope: string; email: string | null };

export async function exchangeCode(
  cfg: GoogleConfig,
  o: { code: string; redirectUri: string; codeVerifier: string },
  f: Fetch = fetch,
): Promise<CodeExchange> {
  const { res, json } = await tokenRequest(
    {
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      code: o.code,
      redirect_uri: o.redirectUri,
      grant_type: "authorization_code",
      code_verifier: o.codeVerifier,
    },
    f,
  );
  if (!res.ok || typeof json.access_token !== "string") throw new Error(`Google sign-in failed (${res.status}).`);
  if (typeof json.refresh_token !== "string") throw new Error("Google did not return offline access. Please try connecting again.");
  const scope = typeof json.scope === "string" ? json.scope : "";
  return {
    refreshToken: json.refresh_token,
    accessToken: json.access_token,
    scope,
    email: typeof json.id_token === "string" ? emailFromIdToken(json.id_token) : null,
  };
}

/** The id_token comes straight from Google's token endpoint over TLS, so its payload is read, not re-verified. */
export function emailFromIdToken(idToken: string): string | null {
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8")) as { email?: unknown };
    return typeof payload.email === "string" ? payload.email : null;
  } catch {
    return null;
  }
}

export function hasDriveScope(scope: string): boolean {
  return scope.split(/\s+/).includes(DRIVE_SCOPE);
}

/** Exchanges a refresh token for a short-lived access token (kept in memory only). */
export async function refreshAccessToken(cfg: GoogleConfig, refreshToken: string, f: Fetch = fetch): Promise<string> {
  const { res, json } = await tokenRequest(
    { client_id: cfg.clientId, client_secret: cfg.clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" },
    f,
  );
  if (res.ok && typeof json.access_token === "string") return json.access_token;
  if (json.error === "invalid_grant") throw new GrantRevokedError();
  throw new Error(`Could not refresh Google access (${res.status}).`);
}

/** Best effort: tells Google to forget the grant when the user disconnects. */
export async function revokeToken(token: string, f: Fetch = fetch): Promise<boolean> {
  try {
    const res = await f(REVOKE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }).toString(),
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}
