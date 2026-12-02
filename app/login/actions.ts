"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAppUrl } from "@/lib/env";
import { cleanDisplayName } from "@/lib/greeting";
import { createClient } from "@/lib/supabase/server";
import {
  fieldErrors,
  newPasswordSchema,
  resetRequestSchema,
  safeNextPath,
  signInSchema,
  signUpSchema,
  type FieldErrors,
} from "@/lib/validation";

export type AuthFormState = {
  status: "idle" | "error" | "success";
  message?: string;
  errors?: FieldErrors;
  email?: string;
};

const UNAVAILABLE: AuthFormState = {
  status: "error",
  message: "Aturan can't reach its server right now. Please try again in a minute.",
};

/** Logs only the error type and message (never form data) so failures show up in Vercel logs. */
function logAuthFailure(step: string, error: unknown) {
  const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  console.error(`[auth] ${step} failed: ${detail}`);
}

async function appOrigin() {
  const h = await headers();
  return getAppUrl(h.get("origin") ?? undefined);
}

export async function signInAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) return { status: "error", errors: fieldErrors(parsed.error), email };

  let error;
  try {
    const supabase = await createClient();
    ({ error } = await supabase.auth.signInWithPassword(parsed.data));
  } catch (e) {
    logAuthFailure("sign-in", e);
    return { ...UNAVAILABLE, email };
  }
  if (error) {
    const unconfirmed = error.code === "email_not_confirmed";
    return {
      status: "error",
      email,
      message: unconfirmed
        ? "Please confirm your email first. Check your inbox for the link."
        : "Email or password is incorrect.",
    };
  }
  redirect(safeNextPath(formData.get("next")));
}

export async function signUpAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = signUpSchema.safeParse({
    name: formData.get("name") ?? "",
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) return { status: "error", errors: fieldErrors(parsed.error), email };

  let result;
  try {
    const supabase = await createClient();
    result = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        emailRedirectTo: `${await appOrigin()}/auth/confirm?next=/dashboard`,
        // Only used to greet the person on the welcome screen.
        data: { display_name: cleanDisplayName(parsed.data.name) },
      },
    });
  } catch (e) {
    logAuthFailure("sign-up", e);
    return { ...UNAVAILABLE, email };
  }
  const { data, error } = result;
  if (error) {
    logAuthFailure("sign-up", `${error.code ?? "unknown"} (${error.status ?? "?"})`);
    if (error.code === "over_email_send_rate_limit") {
      return { status: "error", email, message: "Too many emails sent recently. Please wait an hour and try again." };
    }
    if (error.code === "weak_password") {
      return { status: "error", email, errors: { password: "Please choose a stronger password." } };
    }
    return { status: "error", email, message: "Could not create the account. Please try again." };
  }
  // Email confirmation disabled in Supabase: the user is signed in straight away.
  if (data.session) redirect("/dashboard");
  return {
    status: "success",
    email,
    message: "Check your email for a confirmation link, then sign in.",
  };
}

export async function requestPasswordResetAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = resetRequestSchema.safeParse({ email: formData.get("email") });
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) return { status: "error", errors: fieldErrors(parsed.error), email };

  let error;
  try {
    const supabase = await createClient();
    ({ error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: `${await appOrigin()}/auth/confirm?next=/reset-password`,
    }));
  } catch (e) {
    logAuthFailure("password reset request", e);
    return { ...UNAVAILABLE, email };
  }
  if (error?.code === "over_email_send_rate_limit") {
    return { status: "error", email, message: "Too many emails sent recently. Please wait an hour and try again." };
  }
  // Same answer whether or not the account exists, so emails can't be probed.
  return {
    status: "success",
    email,
    message: "If an account exists for that email, a reset link is on its way.",
  };
}

export async function updatePasswordAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = newPasswordSchema.safeParse({
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) return { status: "error", errors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) {
    return { status: "error", message: "Your reset link has expired. Request a new one from the sign-in page." };
  }
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    return {
      status: "error",
      message: error.code === "same_password"
        ? "Choose a password different from your current one."
        : "Could not update your password. Please try again.",
    };
  }
  redirect("/dashboard");
}

export async function signOutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
