"use client";

import { useActionState, useState } from "react";
import { deleteAccountAction, type DeleteAccountState } from "@/app/(app)/settings/actions";
import { SubmitButton } from "@/components/ui/button";

export function DeleteAccount() {
  const [state, action] = useActionState<DeleteAccountState, FormData>(deleteAccountAction, { status: "idle" });
  const [typed, setTyped] = useState("");
  return (
    <form action={action} className="space-y-3">
      <p className="text-sm text-muted">Permanently deletes your account, expenses, budgets and webhook secret. There is no way to get them back, so export your data first.</p>
      <label htmlFor="confirm-account" className="block text-sm font-medium">Type DELETE to confirm</label>
      <input id="confirm-account" name="confirm" autoComplete="off" autoCapitalize="characters" value={typed} onChange={(e) => setTyped(e.target.value)} className="block h-12 w-full rounded-xl border border-border bg-surface-2 px-4" />
      <SubmitButton variant="secondary" disabled={typed.trim() !== "DELETE"} pendingLabel="Deleting…" className="border-danger/40 text-danger">Delete my account</SubmitButton>
      {state.status === "error" && <p role="alert" className="text-sm text-danger">{state.message}</p>}
    </form>
  );
}
