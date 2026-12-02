import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Encrypts secrets (the Google refresh token) before they are stored, using AES-256-GCM.
 * The key lives only in the server environment (TOKEN_ENCRYPTION_KEY, 32 random bytes as
 * base64), so a copy of the database alone is not enough to use a stored token.
 * Format: v1.<iv>.<tag>.<ciphertext>, each part base64url.
 */
export function getEncryptionKey(env: Record<string, string | undefined> = process.env): Buffer {
  const raw = env.TOKEN_ENCRYPTION_KEY;
  if (!raw) throw new Error("TOKEN_ENCRYPTION_KEY is not set.");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY must be 32 random bytes, base64 encoded.");
  return key;
}

export function encryptSecret(plain: string, key: Buffer = getEncryptionKey()): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), ct.toString("base64url")].join(".");
}

export function decryptSecret(stored: string, key: Buffer = getEncryptionKey()): string {
  const [version, iv, tag, ct] = stored.split(".");
  if (version !== "v1" || !iv || !tag || !ct) throw new Error("Unrecognised encrypted value.");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
}

/** Signs a short-lived value (used for the OAuth "state" so the callback can be trusted). */
export function signValue(value: string, key: Buffer = getEncryptionKey()): string {
  const mac = createHmac("sha256", key).update(value).digest("base64url");
  return `${value}.${mac}`;
}

export function verifySigned(signed: string, key: Buffer = getEncryptionKey()): string | null {
  const i = signed.lastIndexOf(".");
  if (i < 0) return null;
  const value = signed.slice(0, i);
  const expected = Buffer.from(createHmac("sha256", key).update(value).digest("base64url"));
  const given = Buffer.from(signed.slice(i + 1));
  return given.length === expected.length && timingSafeEqual(given, expected) ? value : null;
}
