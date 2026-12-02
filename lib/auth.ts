import "server-only";

import { redirect } from "next/navigation";
import { cleanDisplayName, friendlyName } from "@/lib/greeting";
import { createClient } from "@/lib/supabase/server";

export type CurrentUser = {
  id: string;
  email: string | null;
  /** The name the person gave (Settings or sign-up), or a first name guessed from their email. */
  name: string | null;
  /** Only the name the person gave, for showing in a form. */
  chosenName: string | null;
};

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
  const meta = data.claims.user_metadata as { display_name?: unknown } | undefined;
  const chosenName = typeof meta?.display_name === "string" && meta.display_name.trim() ? cleanDisplayName(meta.display_name) || null : null;
  return { id: sub, email, name: chosenName ?? friendlyName(email), chosenName };
}
