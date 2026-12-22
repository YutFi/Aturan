import type { Metadata } from "next";
import Link from "next/link";
import { Archive, Calculator, PiggyBank, ChevronRight, HeartPulse, Home, Landmark, Receipt, Settings, Smartphone } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import type { LucideIcon } from "lucide-react";

export const metadata: Metadata = { title: "More" };

type Item = { href: string; title: string; text: string; icon: LucideIcon; tint: string };

const TOOLS: Item[] = [
  { href: "/budgets", title: "Budgets", text: "Monthly limits, overall and by category", icon: PiggyBank, tint: "#10b981" },
  { href: "/health", title: "Money health", text: "A 0 to 100 score from how you spend and save", icon: HeartPulse, tint: "#f43f5e" },
  { href: "/payments", title: "Tax & payments", text: "Income tax, road tax and zakat, with reminders", icon: Landmark, tint: "#8b5cf6" },
  { href: "/loan", title: "Loan calculator", text: "Home, car and personal loans, reducing or flat rate", icon: Calculator, tint: "#0ea5e9" },
  { href: "/bills", title: "Bills and subscriptions", text: "What repeats, and what is due soon", icon: Receipt, tint: "#f59e0b" },
];

const APP: Item[] = [
  { href: "/setup", title: "Connect your payments", text: "AutoTrack, Shortcut and Google Drive backup", icon: Smartphone, tint: "#10b981" },
  { href: "/archive", title: "Monthly archive", text: "Backups, exports and clean-up", icon: Archive, tint: "#6366f1" },
  { href: "/settings", title: "Settings", text: "Name, currency, look and account", icon: Settings, tint: "#64748b" },
];

export default function MorePage() {
  return (
    <div className="space-y-6">
      <PageHeader title="More" sub="Tools for your money, and the app itself." />
      <Section title="Money tools" items={TOOLS} />
      <Section title="Aturan" items={APP} />
      <p className="flex items-center justify-center gap-1.5 pt-2 text-xs text-muted"><Home size={14} aria-hidden="true" /> Your data stays yours. Nothing here is financial advice.</p>
    </div>
  );
}

function Section({ title, items }: { title: string; items: Item[] }) {
  return (
    <section aria-label={title} className="space-y-2">
      <h2 className="px-1 text-sm font-semibold text-muted">{title}</h2>
      <ul className="card divide-y divide-border overflow-hidden">
        {items.map(({ href, title: t, text, icon: Icon, tint }) => (
          <li key={href}>
            <Link href={href} className="press flex min-h-[4.5rem] items-center gap-3.5 px-4 py-3 hover:bg-surface-2">
              <span aria-hidden="true" className="inline-flex size-11 shrink-0 items-center justify-center rounded-2xl" style={{ background: `color-mix(in srgb, ${tint} 16%, transparent)`, color: tint }}>
                <Icon size={22} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{t}</span>
                <span className="block text-xs text-muted">{text}</span>
              </span>
              <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
