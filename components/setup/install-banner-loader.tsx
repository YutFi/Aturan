import { InstallBanner } from "@/components/setup/install-banner";
import { requireUser } from "@/lib/auth";
import { getShortcutUrl } from "@/lib/shortcut-link";
import { createClient } from "@/lib/supabase/server";

/** Shows the install banner until the person's Shortcut has sent its first message. */
export async function InstallBannerLoader() {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("webhook_secret_status");
  if (error) return null;
  const status = Array.isArray(data) ? data[0] : null;
  if (status?.last_used_at) return null;
  return <InstallBanner url={getShortcutUrl()} />;
}
