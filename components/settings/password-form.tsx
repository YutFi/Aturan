"use client";

import { useState } from "react";
import { Field } from "@/components/ui/field";
import { createClient } from "@/lib/supabase/client";
import { fieldErrors, newPasswordSchema, type FieldErrors } from "@/lib/validation";

export function PasswordForm() {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const parsed = newPasswordSchema.safeParse({ password: data.get("password"), confirmPassword: data.get("confirmPassword") });
    if (!parsed.success) { setErrors(fieldErrors(parsed.error)); setMessage(null); return; }
    setErrors({});
    setBusy(true);
    const { error } = await createClient().auth.updateUser({ password: parsed.data.password });
    setBusy(false);
    if (error) {
      setMessage({ ok: false, text: error.code === "same_password" ? "Choose a password different from your current one." : error.code === "weak_password" ? "Please choose a stronger password." : "Could not change the password. Please try again." });
      return;
    }
    form.reset();
    setMessage({ ok: true, text: "Password changed." });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label="New password" name="password" type="password" autoComplete="new-password" error={errors.password} hint="At least 8 characters." />
      <Field label="Confirm new password" name="confirmPassword" type="password" autoComplete="new-password" error={errors.confirmPassword} />
      <button type="submit" disabled={busy} className="press h-12 w-full rounded-xl border border-border bg-surface-2 font-semibold disabled:opacity-60">{busy ? "Changing…" : "Change password"}</button>
      {message && <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-accent-strong" : "text-danger"}`}>{message.text}</p>}
    </form>
  );
}
