import type { Metadata } from "next";
import { LoanCalculator } from "@/components/tools/loan-calculator";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Loan calculator" };

export default function LoanPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageHeader title="Loan calculator" sub="See what a home, car or personal loan really costs." />
      <LoanCalculator />
    </div>
  );
}
