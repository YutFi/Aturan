import { nowMs } from "@/lib/clock";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Car, HandCoins } from "lucide-react";
import { IncomeTaxCard } from "@/components/payments/income-tax-card";
import { PaymentCard } from "@/components/payments/payment-card";
import { requireUser } from "@/lib/auth";
import { loadProfile, loadTaxProfiles } from "@/lib/data";
import { dayKeyOf } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Tax & payments" };

export default function PaymentsPage() {
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Tax &amp; payments</h1>
        <p className="mt-1 text-sm text-muted">What you owe each year, in one place. Tap one to open it.</p>
      </header>
      <ul className="grid gap-3 md:grid-cols-2">
        <Suspense fallback={<li aria-hidden="true" className="h-40 animate-pulse rounded-2xl bg-surface" />}>
          <IncomeTax />
        </Suspense>
        <PaymentCard
          testId="payments-zakat" href="/payments/zakat" icon={<HandCoins size={20} />} title="Zakat" subtitle="2.5% of what you keep"
          big="Work it out" note="Income, savings, gold, silver or EPF."
        />
        <PaymentCard
          testId="payments-road-tax" href="/payments/road-tax" icon={<Car size={20} />} title="Road tax" subtitle="Car, West Malaysia"
          big="Check the amount" note="Pick your engine size to see the yearly amount."
        />
      </ul>
      <p className="text-xs text-muted">These are estimates to help you plan, not tax or religious advice. The office that collects each one has the final say.</p>
    </div>
  );
}

async function IncomeTax() {
  const user = await requireUser();
  const supabase = await createClient();
  const [{ profile }, taxProfiles] = await Promise.all([loadProfile(supabase, user.id), loadTaxProfiles(supabase)]);
  return <IncomeTaxCard rows={taxProfiles.rows} today={dayKeyOf(nowMs(), profile.timezone)} />;
}
