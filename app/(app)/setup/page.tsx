import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Setup" };

export default function SetupPage() {
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-semibold tracking-tight">Setup</h1>
      <Suspense fallback={null}>
        <Guard />
      </Suspense>
      <p className="text-sm text-muted">This screen is coming in a later phase.</p>
    </div>
  );
}

async function Guard() {
  await requireUser();
  return null;
}
