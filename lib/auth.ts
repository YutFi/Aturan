import "server-only";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type CurrentUser = { id: string; email: string | null };

/**
 * Returns the verified signed-in user or redirects to /login.
 * getClaims() verifies the JWT signature, so the id can be trusted.
 */
export async function requireUser(): Promise<CurrentUser> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  if (error || !sub) redirect("/login");
  const email = typeof data.claims.email === "string" ? data.claims.email : null;
  return { id: sub, email };
}
