import type { Metadata } from "next";
import { Suspense } from "react";
import { Logo } from "@/components/ui/logo";
import { AuthPanel } from "./auth-panel";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="safe-top safe-bottom safe-x mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-8 py-10">
      <div className="anim-rise"><Logo tagline /></div>
      <Suspense fallback={<div className="skeleton h-96 rounded-2xl border border-border" />}>
        <AuthPanel />
      </Suspense>
      <p className="anim-fade text-center text-xs text-muted" style={{ animationDelay: "400ms" }}>
        Your data is private to your account. Never paste real bank messages into public places.
      </p>
    </main>
  );
}
