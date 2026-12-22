import type { Metadata } from "next";
import { RoadTaxCalculator } from "@/components/payments/road-tax-calculator";
import { PaymentsHead } from "@/components/payments/page-head";

export const metadata: Metadata = { title: "Road tax" };

export default function Page() {
  return (
    <div className="space-y-5">
      <PaymentsHead title="Road tax" intro="See the yearly road tax for a car in West Malaysia." />
      <RoadTaxCalculator />
    </div>
  );
}
