"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Ellipsis, Landmark, LayoutDashboard, LineChart } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

const home = { href: "/dashboard", label: "Home", icon: LayoutDashboard } as const;
const analytics = { href: "/analytics", label: "Analytics", icon: LineChart } as const;
const budgets = { href: "/budgets", label: "Budgets" } as const;
const payments = { href: "/payments", label: "Payments", icon: Landmark } as const;
const more = { href: "/more", label: "More", icon: Ellipsis } as const;

/** Pages that live under "More": the tools and the settings. */
const MORE_ROUTES = ["/more", "/budgets", "/bills", "/payments", "/tax", "/loan", "/health", "/setup", "/autotrack", "/settings", "/archive", "/parser-test"];

const topItems = [home, analytics, budgets, { href: "/bills", label: "Bills" }, { href: "/payments", label: "Tax & payments" }, { href: "/more", label: "More" }] as const;

export function AppNav({ variant, center }: { variant: "top" | "bottom"; center?: ReactNode }) {
  const pathname = usePathname();
  const under = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  // Desktop shows Bills and Tax & payments as their own tabs, so More is only lit for the rest.
  const topOwned = ["/budgets", "/bills", "/payments", "/tax"];
  const isActive = (href: string) => (href === "/more" ? MORE_ROUTES.some(under) && !topOwned.some(under) : under(href));

  if (variant === "top") {
    return (
      <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
        {topItems.map(({ href, label }) => (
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

  const slot = (item: { href: string; label: string; icon: LucideIcon }) => {
    const active = item.href === "/more" ? MORE_ROUTES.some(under) : under(item.href);
    const Icon = item.icon;
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          aria-current={active ? "page" : undefined}
          className={`press flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-[1.25rem] text-[11px] font-medium ${active ? "bg-accent/15 text-accent-strong" : "text-muted"}`}
        >
          <Icon size={21} strokeWidth={active ? 2.4 : 1.9} aria-hidden="true" className={`transition-transform duration-300 ${active ? "-translate-y-px scale-110" : ""}`} />
          {item.label}
        </Link>
      </li>
    );
  };

  return (
    <nav aria-label="Main" className="nav-pinned safe-bottom pointer-events-none fixed inset-x-0 bottom-0 z-20 px-3 md:hidden">
      <ul className="pointer-events-auto mx-auto grid max-w-md grid-cols-5 items-center gap-1 glass-bar rounded-[1.75rem] border border-border p-1.5 shadow-[var(--shadow-lg)] backdrop-blur-xl">
        {slot(home)}
        {slot(analytics)}
        <li className="flex justify-center">
          <div className="-mt-7">{center}</div>
        </li>
        {slot(payments)}
        {slot(more)}
      </ul>
    </nav>
  );
}
