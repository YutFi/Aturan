/** Account deletion server action, with Supabase replaced by fakes. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { deleted: [] as string[], deleteError: null as null | Error, signedOut: false };

vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`REDIRECT:${to}`); },
}));
vi.mock("@/lib/auth", () => ({ requireUser: async () => ({ id: "user-1", email: "a@example.test" }) }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    auth: { admin: { deleteUser: async (id: string) => { if (state.deleteError) return { error: state.deleteError }; state.deleted.push(id); return { error: null }; } } },
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { signOut: async () => { state.signedOut = true; return { error: null }; } } }),
}));

import { deleteAccountAction } from "@/app/(app)/settings/actions";

function form(values: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
}

beforeEach(() => {
  state.deleted = [];
  state.deleteError = null;
  state.signedOut = false;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("deleteAccountAction", () => {
  it("does nothing without the typed confirmation", async () => {
    for (const confirm of ["", "delete", "yes"]) {
      const res = await deleteAccountAction({ status: "idle" }, form({ confirm }));
      expect(res.status).toBe("error");
    }
    expect(state.deleted).toEqual([]);
  });

  it("deletes only the signed-in user, ignoring any id in the form, then signs out and redirects", async () => {
    await expect(deleteAccountAction({ status: "idle" }, form({ confirm: "DELETE", user_id: "someone-else" }))).rejects.toThrow("REDIRECT:/login");
    expect(state.deleted).toEqual(["user-1"]);
    expect(state.signedOut).toBe(true);
  });

  it("reports failure without redirecting when the delete fails", async () => {
    state.deleteError = new Error("boom");
    const res = await deleteAccountAction({ status: "idle" }, form({ confirm: "DELETE" }));
    expect(res.status).toBe("error");
    expect(res.message).not.toContain("boom");
    expect(state.signedOut).toBe(false);
  });
});
