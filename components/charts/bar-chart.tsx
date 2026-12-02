import type { CSSProperties } from "react";

/** Vertical bar chart in plain SVG. Server-safe: no state, no browser APIs. */
export type Bar = { label: string; value: number; tooltip: string; highlight?: boolean };

export function BarChart({
  bars,
  ariaLabel,
  labelEvery = 1,
  height = 140,
}: {
  bars: Bar[];
  ariaLabel: string;
  /** Show every n-th x label, so 31 days of the month stay legible on a phone. */
  labelEvery?: number;
  height?: number;
}) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  const width = 320;
  const labelSpace = 20;
  const plotH = height - labelSpace;
  const slot = width / bars.length;
  const barW = Math.max(3, Math.min(28, slot * 0.62));
  const hasData = bars.some((b) => b.value > 0);

  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={ariaLabel} className="block h-auto w-full">
        <line x1="0" x2={width} y1={plotH} y2={plotH} stroke="var(--border)" />
        {bars.map((b, i) => {
          const h = b.value > 0 ? Math.max(3, (b.value / max) * (plotH - 6)) : 0;
          const x = i * slot + (slot - barW) / 2;
          return (
            <g key={`${b.label}-${i}`}>
              <title>{b.tooltip}</title>
              {h > 0 && (
                <rect className="bar-grow" style={{ "--i": i } as CSSProperties} x={x} y={plotH - h} width={barW} height={h} rx={Math.min(4, barW / 2)} fill={b.highlight ? "var(--accent-strong)" : "var(--accent)"} opacity={b.highlight ? 1 : 0.8} />
              )}
              {i % labelEvery === 0 && (
                <text x={i * slot + slot / 2} y={height - 5} textAnchor="middle" fontSize="10" fill="var(--muted)">{b.label}</text>
              )}
            </g>
          );
        })}
      </svg>
      {!hasData && <figcaption className="mt-1 text-center text-xs text-muted">No spending in this period.</figcaption>}
      <ul className="sr-only">{bars.map((b, i) => (<li key={i}>{b.tooltip}</li>))}</ul>
    </figure>
  );
}
