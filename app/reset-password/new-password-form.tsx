"use client";

import { useActionState } from "react";
import { Field } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { updatePasswordAction, type AuthFormState } from "../login/actions";

const initial: AuthFormState = { status: "idle" };

export function NewPasswordForm() {
  const [state, action] = useActionState(updatePasswordAction, initial);
  return (
    <form action={action} className="space-y-4" noValidate>
      {state.message && <Notice tone="error">{state.message}</Notice>}
      <Field label="New password" name="password" type="password" autoComplete="new-password" required minLength={8} hint="At least 8 characters." error={state.errors?.password} />
      <Field label="Confirm new password" name="confirmPassword" type="password" autoComplete="new-password" required error={state.errors?.confirmPassword} />
      <SubmitButton pendingLabel="Saving…">Save password</SubmitButton>
    </form>
  );
}
