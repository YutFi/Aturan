import { RememberName } from "@/components/ui/user-name";
import { requireUser } from "@/lib/auth";

/** Passes the signed-in person's name to the browser so the welcome screen can greet them. */
export async function NameKeeper() {
  const user = await requireUser();
  return <RememberName name={user.name} />;
}
