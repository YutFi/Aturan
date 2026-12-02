"use client";

import { useEffect, useRef } from "react";
import { formatMoney } from "@/lib/money";

/**
 * Money that counts up to its value when it appears. The server renders the real number, so nothing
 * is wrong with scripts off or for people who ask their phone for reduced motion; the count is only
 * a flourish. It writes straight to the text node, which keeps it cheap and off React's render path.
 */
export function CountUp({ cents, currency, duration = 800 }: { cents: number; currency: string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches || cents === 0) return;
    const sign = cents < 0 ? -1 : 1;
    const target = Math.abs(cents);
    let frame = 0;
    let start = 0;
    const tick = (t: number) => {
      if (!start) start = t;
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = formatMoney(sign * Math.round(target * eased), currency);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      el.textContent = formatMoney(cents, currency);
    };
  }, [cents, currency, duration]);
  return <span ref={ref}>{formatMoney(cents, currency)}</span>;
}
