"use client";

import { Check } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Sparkline } from "@/components/charts/sparkline";
import { BrandBadge } from "@/components/ui/brand-badge";
import type { AccountCard } from "@/lib/accounts";
import { inkFor } from "@/lib/brands";
import { formatMoney } from "@/lib/money";
import { useAccountFilter } from "@/lib/use-account-filter";

const KIND_LABEL = { bank: "Bank", wallet: "E-wallet", account: "Account", other: "No account named" } as const;

/**
 * The wallet: a row of cards you swipe through. The first is the whole month (passed in as `hero`);
 * after it comes one card per bank or wallet, filled in on its own from your payments. No balance to
 * type in. Tap a card to see only that account's transactions below; tap it again to clear.
 */
export function WalletRail({ hero, accounts, currency, now }: { hero: ReactNode; accounts: AccountCard[]; currency: string; now: number }) {
  const [selected, select] = useAccountFilter();
  const rail = useRef<HTMLUListElement>(null);
  const [page, setPage] = useState(0);
  const total = accounts.length + 1;

  function onScroll() {
    const el = rail.current;
    if (!el) return;
    const kids = [...el.children] as HTMLElement[];
    const mid = el.scrollLeft + el.clientWidth / 2;
    let best = 0, dist = Infinity;
    kids.forEach((k, i) => { const d = Math.abs(k.offsetLeft + k.offsetWidth / 2 - mid); if (d < dist) { dist = d; best = i; } });
    setPage(best);
  }

  return (
    <section aria-label="Your accounts" className="space-y-3">
      <ul ref={rail} data-scroll-x onScroll={onScroll} className="wallet-rail -mx-4 flex snap-x snap-mandatory items-stretch gap-3 overflow-x-auto px-4 pb-1">
        <li className="wallet-slide snap-center">{hero}</li>
        {accounts.map((a) => (
          <li key={a.id} className="wallet-slide snap-center">
            <AccountFace card={a} currency={currency} now={now} selected={selected === a.id} onPick={() => select(selected === a.id ? "" : a.id)} />
          </li>
        ))}
      </ul>
      {total > 1 && (
        <div aria-hidden="true" className="flex justify-center gap-1.5">
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={`h-1.5 rounded-full transition-all ${i === page ? "w-5 bg-accent" : "w-1.5 bg-border"}`} />
          ))}
        </div>
      )}
    </section>
  );
}

function AccountFace({ card, currency, now, selected, onPick }: { card: AccountCard; currency: string; now: number; selected: boolean; onPick: () => void }) {
  const base = card.brand?.color ?? (card.kind === "other" ? "#475569" : "#6d28d9");
  const ink = inkFor(base);
  const dark = ink === "#ffffff";
  const soft = dark ? "rgb(255 255 255 / 0.74)" : "rgb(27 21 48 / 0.7)";
  const up = card.changePercent !== null && card.changePercent > 0;
  const moved = card.toppedUpCents - card.movedOutCents;
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={selected}
      aria-label={`${card.name}: spent ${formatMoney(card.spentCents, currency)} this month. ${selected ? "Showing only this account. Tap to show all." : "Tap to show only this account."}`}
      className="account-card press text-left"
      style={{
        color: ink,
        background: `radial-gradient(120% 90% at 100% 0%, rgb(255 255 255 / ${dark ? 0.2 : 0.35}), transparent 55%), linear-gradient(145deg, ${base}, color-mix(in srgb, ${base} ${dark ? 62 : 80}%, #000))`,
        outline: selected ? `3px solid var(--accent-strong)` : undefined,
        outlineOffset: 2,
      }}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2.5">
          {card.brand ? <BrandBadge brand={card.brand} size={34} /> : <span aria-hidden="true" className="inline-flex size-[34px] items-center justify-center rounded-xl text-sm font-bold" style={{ background: dark ? "rgb(255 255 255 / 0.2)" : "rgb(0 0 0 / 0.12)" }}>{card.name.slice(0, 1).toUpperCase()}</span>}
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold">{card.name}</span>
            <span className="block text-[11px]" style={{ color: soft }}>{KIND_LABEL[card.kind]}</span>
          </span>
        </span>
        {selected ? <span className="inline-flex items-center gap-1 rounded-full bg-black/25 px-2 py-0.5 text-[11px] font-semibold text-white"><Check size={12} aria-hidden="true" />Showing</span> : card.changePercent !== null ? (
          <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ background: dark ? "rgb(255 255 255 / 0.2)" : "rgb(0 0 0 / 0.1)" }} title="Against the same days last month">{up ? "+" : ""}{card.changePercent}%</span>
        ) : null}
      </span>

      <span className="mt-4 block text-xs" style={{ color: soft }}>Spent this month</span>
      <span className="money block truncate text-[1.9rem] leading-tight font-bold">{formatMoney(card.spentCents, currency)}</span>

      <Sparkline values={card.spark} label={`${card.name}: spending over the last 14 days`} className="mt-2 h-8 w-full" />

      <span className="mt-3 grid grid-cols-3 gap-2 text-xs">
        <Stat label="Received" value={formatMoney(card.receivedCents, currency)} soft={soft} />
        <Stat label={moved < 0 ? "Moved out" : "Topped up"} value={formatMoney(Math.abs(moved), currency)} soft={soft} />
        <Stat label="Of spending" value={`${card.sharePercent}%`} soft={soft} />
      </span>
      <span className="mt-2.5 block text-[11px]" style={{ color: soft }}>{card.lastAt ? `Last used ${ago(card.lastAt, now)}` : "No payments yet"}</span>
    </button>
  );
}

function Stat({ label, value, soft }: { label: string; value: string; soft: string }) {
  return (
    <span className="block min-w-0">
      <span className="block truncate" style={{ color: soft }}>{label}</span>
      <span className="money block truncate font-bold">{value}</span>
    </span>
  );
}

/** "just now", "3 h ago", "yesterday", "5 days ago". */
export function ago(iso: string, now: number): string {
  const mins = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (mins < 2) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}
