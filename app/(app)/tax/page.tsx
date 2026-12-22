import type { Metadata } from "next";
import { TaxCalculator } from "@/components/tools/tax-calculator";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Income tax" };

export default function TaxPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageHeader title="Income tax" sub="Estimate your Malaysian income tax, with every relief in one place." />
      <TaxCalculator />
    </div>
  );
}
