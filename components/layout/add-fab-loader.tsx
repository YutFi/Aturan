import { loadProfile } from "@/lib/data";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AddFab } from "./add-fab";

/** Looks up the person's main currency so the "+" sheet starts with the right one. */
export async function AddFabLoader() {
  const user = await requireUser();
  const supabase = await createClient();
  const { profile } = await loadProfile(supabase, user.id);
  return <AddFab defaultCurrency={profile.default_currency} />;
}

/** Shown while the currency loads, so the bar never has a hole in it. */
export function AddFabPlaceholder() {
  return <span aria-hidden="true" className="fab opacity-60" />;
}
