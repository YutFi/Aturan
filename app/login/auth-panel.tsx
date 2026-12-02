"use client";

import { useActionState, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Field } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import {
  requestPasswordResetAction,
  signInAction,
  signUpAction,
  type AuthFormState,
} from "./actions";

type Mode = "signin" | "signup" | "reset";
const initial: AuthFormState = { status: "idle" };

const titles: Record<Mode, { heading: string; sub: string }> = {
  signin: { heading: "Welcome back", sub: "Sign in to see your spending." },
  signup: { heading: "Create your account", sub: "Start tracking in under a minute." },
  reset: { heading: "Reset your password", sub: "We'll email you a secure link." },
};

export function AuthPanel() {
  const params = useSearchParams();
  const [mode, setMode] = useState<Mode>("signin");
  const linkError = params.get("error") === "link";

  return (
    <section className="card anim-rise p-5 sm:p-6" style={{ animationDelay: "120ms" }}>
      {mode !== "reset" && (
        <div role="tablist" aria-label="Account" className="mb-6 grid grid-cols-2 rounded-xl bg-surface-2 p-1">
          {(["signin", "signup"] as const).map((m) => (
            <button
              key={m}
              role="tab"
              type="button"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={`press h-11 rounded-lg text-sm font-medium ${mode === m ? "bg-bg text-text shadow" : "text-muted"}`}
            >
              {m === "signin" ? "Sign in" : "Register"}
            </button>
          ))}
        </div>
      )}

      <h1 className="text-xl font-semibold tracking-tight">{titles[mode].heading}</h1>
      <p className="mt-1 mb-5 text-sm text-muted">{titles[mode].sub}</p>

      {linkError && mode === "signin" && (
        <div className="mb-4">
          <Notice tone="error">That link is invalid or has expired. Please try again.</Notice>
        </div>
      )}

      {mode === "signin" && <SignInForm next={params.get("next") ?? "/dashboard"} onForgot={() => setMode("reset")} />}
      {mode === "signup" && <SignUpForm />}
      {mode === "reset" && <ResetForm onBack={() => setMode("signin")} />}
    </section>
  );
}

function SignInForm({ next, onForgot }: { next: string; onForgot: () => void }) {
  const [state, action] = useActionState(signInAction, initial);
  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="next" value={next} />
      {state.message && <Notice tone="error">{state.message}</Notice>}
      <Field label="Email" name="email" type="email" autoComplete="email" inputMode="email" required defaultValue={state.email} error={state.errors?.email} />
      <Field label="Password" name="password" type="password" autoComplete="current-password" required error={state.errors?.password} />
      <SubmitButton pendingLabel="Signing in…">Sign in</SubmitButton>
      <button type="button" onClick={onForgot} className="min-h-11 w-full py-2 text-sm text-muted underline-offset-4 hover:text-text hover:underline">
        Forgot password?
      </button>
    </form>
  );
}

function SignUpForm() {
  const [state, action] = useActionState(signUpAction, initial);
  if (state.status === "success") return <Notice tone="success">{state.message}</Notice>;
  return (
    <form action={action} className="space-y-4" noValidate>
      {state.message && <Notice tone="error">{state.message}</Notice>}
      <Field label="Your name (optional)" name="name" autoComplete="given-name" hint="Aturan uses it to say hello when you open the app." maxLength={40} error={state.errors?.name} />
      <Field label="Email" name="email" type="email" autoComplete="email" inputMode="email" required defaultValue={state.email} error={state.errors?.email} />
      <Field label="Password" name="password" type="password" autoComplete="new-password" required minLength={8} hint="At least 8 characters." error={state.errors?.password} />
      <Field label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" required error={state.errors?.confirmPassword} />
      <SubmitButton pendingLabel="Creating account…">Create account</SubmitButton>
    </form>
  );
}

function ResetForm({ onBack }: { onBack: () => void }) {
  const [state, action] = useActionState(requestPasswordResetAction, initial);
  return (
    <form action={action} className="space-y-4" noValidate>
      {state.message && <Notice tone={state.status === "success" ? "success" : "error"}>{state.message}</Notice>}
      <Field label="Email" name="email" type="email" autoComplete="email" inputMode="email" required defaultValue={state.email} error={state.errors?.email} />
      <SubmitButton pendingLabel="Sending…">Send reset link</SubmitButton>
      <button type="button" onClick={onBack} className="w-full py-2 text-sm text-muted hover:text-text">
        Back to sign in
      </button>
    </form>
  );
}
