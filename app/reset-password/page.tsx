import type { Metadata } from "next";
import { Logo } from "@/components/ui/logo";
import { NewPasswordForm } from "./new-password-form";

export const metadata: Metadata = { title: "Choose a new password" };

export default function ResetPasswordPage() {
  return (
    <main className="safe-top safe-bottom safe-x mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-8 py-10">
      <Logo tagline />
      <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6">
        <h1 className="text-xl font-semibold tracking-tight">Choose a new password</h1>
        <p className="mt-1 mb-5 text-sm text-muted">You opened a password reset link. Set your new password below.</p>
        <NewPasswordForm />
      </section>
    </main>
  );
}
