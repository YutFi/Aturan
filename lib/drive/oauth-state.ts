import { createHash, randomBytes } from "node:crypto";
import { signValue, verifySigned } from "@/lib/drive/crypto";

export const OAUTH_COOKIE = "aturan_google_oauth";
const MAX_AGE_SECONDS = 600;

/** Random state + PKCE verifier, bound to the signed-in user and an expiry, in one signed cookie value. */
export function newOAuthState(userId: string, now = Date.now(), key?: Buffer) {
  const state = randomBytes(16).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const expires = now + MAX_AGE_SECONDS * 1000;
  const cookie = signValue(`${state}|${verifier}|${userId}|${expires}`, key);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { state, challenge, cookie, maxAge: MAX_AGE_SECONDS };
}

/** Returns the verifier when the cookie is genuine, unexpired, for this user, and matches the returned state. */
export function checkOAuthState(cookie: string | undefined, returnedState: string | null, userId: string, now = Date.now(), key?: Buffer): string | null {
  if (!cookie || !returnedState) return null;
  const value = verifySigned(cookie, key);
  if (!value) return null;
  const [state, verifier, uid, expires] = value.split("|");
  if (state !== returnedState || uid !== userId || Number(expires) < now || !verifier) return null;
  return verifier;
}
