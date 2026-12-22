"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Landmark, LayoutDashboard, LineChart, PiggyBank, Settings } from "lucide-react";

const items = [
  { href: "/dashboard", label: "Home", icon: LayoutDashboard },
  { href: "/analytics", label: "Analytics", icon: LineChart },
  { href: "/budgets", label: "Budgets", icon: PiggyBank },
  { href: "/payments", label: "Payments", icon: Landmark },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

export function AppNav({ variant }: { variant: "top" | "bottom" }) {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  if (variant === "top") {
    return (
      <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
        {items.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            aria-current={isActive(href) ? "page" : undefined}
            className={`press rounded-lg px-3 py-2 text-sm font-medium ${isActive(href) ? "bg-surface-2 text-text" : "text-muted hover:text-text"}`}
          >
            {label}
          </Link>
        ))}
      </nav>
    );
  }

  return (
    <nav aria-label="Main" className="nav-pinned safe-bottom pointer-events-none fixed inset-x-0 bottom-0 z-20 px-3 md:hidden">
      <ul className="pointer-events-auto mx-auto grid max-w-md grid-cols-5 gap-1 glass-bar rounded-[1.75rem] border border-border p-1.5 shadow-[var(--shadow-lg)] backdrop-blur-xl">
        {items.map(({ href, label, icon: Icon }) => {
          const active = isActive(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`press flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-[1.25rem] text-[11px] font-medium ${active ? "bg-accent/15 text-accent-strong" : "text-muted"}`}
              >
                <Icon size={21} strokeWidth={active ? 2.4 : 1.9} aria-hidden="true" className={`transition-transform duration-300 ${active ? "-translate-y-px scale-110" : ""}`} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
