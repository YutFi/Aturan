/**
 * The Supabase address must be just the origin, e.g. https://abc.supabase.co. The dashboard's
 * "Data API" page shows it with /rest/v1 on the end, and pasting that makes every sign-in call
 * a 404, so anything after the host is dropped here.
 */
export function normalizeSupabaseUrl(raw: string | undefined | null): string | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : value.replace(/\/+$/, "");
  } catch {
    return value.replace(/\/+$/, "");
  }
}

/**
 * Public (browser-safe) Supabase settings. Supports the newer publishable key
 * (sb_publishable_...) and falls back to the legacy anon key.
 */
export function getPublicSupabaseEnv() {
  const url = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return { url, key };
}

export function requirePublicSupabaseEnv() {
  const env = getPublicSupabaseEnv();
  if (!env) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY).",
    );
  }
  return env;
}

/** Absolute origin used in auth email links. */
export function getAppUrl(fallbackOrigin?: string) {
  const fromEnv =
    process.env.NEXT_PUBLIC_APP_URL ??
    (process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : undefined);
  return (fromEnv ?? fallbackOrigin ?? "http://localhost:3000").replace(/\/$/, "");
}
