import type { Metadata } from "next";
import { ZakatCalculator } from "@/components/payments/zakat-calculator";
import { PaymentsHead } from "@/components/payments/page-head";

export const metadata: Metadata = { title: "Zakat" };

export default function Page() {
  return (
    <div className="space-y-5">
      <PaymentsHead title="Zakat" intro="Work out zakat on your income, savings, gold, silver or EPF." />
      <ZakatCalculator />
    </div>
  );
}
