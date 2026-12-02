import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { requirePublicSupabaseEnv } from "@/lib/env";

/**
 * Supabase client for Server Components, Server Actions and Route Handlers.
 * Acts as the signed-in user (RLS applies). Create a new one per request.
 */
export async function createClient() {
  // Read cookies first: this marks the render as request-time, so a build without
  // Supabase variables (e.g. CI) never tries to create a client while prerendering.
  const cookieStore = await cookies();
  // Auth code reads the clock (Date.now) to check token expiry. With Cache Components,
  // that is only allowed once the render is explicitly bound to the request.
  await connection();
  const { url, key } = requirePublicSupabaseEnv();

  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // The proxy refreshes the session, so this is safe to ignore.
        }
      },
    },
  });
}
