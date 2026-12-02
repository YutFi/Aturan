import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { ParserTester } from "./parser-tester";

export const metadata: Metadata = { title: "Parser test" };

export default function ParserTestPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Parser test</h1>
        <p className="mt-1 text-sm text-muted">
          Paste a notification to see how Aturan reads it. Nothing is saved until you check the details and confirm.
          Use synthetic examples only, never real bank messages.
        </p>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-surface" />}>
        <Guard />
      </Suspense>
    </div>
  );
}

async function Guard() {
  await requireUser();
  return <ParserTester />;
}
