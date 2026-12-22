/** Money is handled as integer cents so sums never pick up floating-point error. */

export function toCents(value: string | number): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export function centsToDecimalString(cents: number): string {
  return (cents / 100).toFixed(2);
}

const formatters = new Map<string, Intl.NumberFormat>();

export function formatMoney(cents: number, currency: string): string {
  let f = formatters.get(currency);
  if (!f) {
    try {
      f = new Intl.NumberFormat("en-MY", { style: "currency", currency });
    } catch {
      f = new Intl.NumberFormat("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    formatters.set(currency, f);
  }
  const text = f.format(cents / 100);
  return formatters.get(currency) && /^[\d.,\-\s]+$/.test(text) ? `${currency} ${text}` : text;
}

/** "+12%" / "-5%" / null when there is nothing to compare with. */
export function percentChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/** What a person types for an amount: "60,000.50" and "RM 60000" both work; anything else counts as zero. */
export function typedRinggitToCents(text: string): number {
  const cleaned = text.replace(/RM/gi, "").replace(/[,\s]/g, "");
  if (cleaned === "" || !/^\d*\.?\d*$/.test(cleaned)) return 0;
  return toCents(cleaned);
}
