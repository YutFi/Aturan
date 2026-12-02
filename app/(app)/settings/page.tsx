import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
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
