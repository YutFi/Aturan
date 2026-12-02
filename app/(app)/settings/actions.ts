"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type DeleteAccountState = { status: "idle" | "error"; message?: string };

const DELETE_PHRASE = "DELETE";

/**
 * Permanently deletes the signed-in user. The id comes from the verified session, never from the
 * form. Deleting the auth user cascades to the profile, expenses, budgets and webhook secret.
 */
export async function deleteAccountAction(_prev: DeleteAccountState, formData: FormData): Promise<DeleteAccountState> {
  const user = await requireUser();
  if (String(formData.get("confirm") ?? "").trim() !== DELETE_PHRASE) {
    return { status: "error", message: `Type ${DELETE_PHRASE} in capitals to confirm.` };
  }

  try {
    const admin = createAdminClient();
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) throw error;
  } catch (e) {
    const name = e instanceof Error ? e.name : typeof e;
    console.error(`[settings] account deletion failed: ${name}`);
    return { status: "error", message: "Could not delete your account. Nothing was changed. Please try again." };
  }

  try {
    const supabase = await createClient();
    await supabase.auth.signOut();
  } catch {
    // The session is already invalid because the user no longer exists.
  }
  redirect("/login");
}
