/** A tiny still line of recent daily values. Decoration plus a text summary for screen readers. */
export function Sparkline({ values, label, className }: { values: number[]; label: string; className?: string }) {
  const max = Math.max(...values, 1);
  const w = 120, h = 32, pad = 2;
  const step = (w - pad * 2) / Math.max(1, values.length - 1);
  const pts = values.map((v, i) => [pad + i * step, h - pad - (v / max) * (h - pad * 2)] as const);
  const line = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)} ${h} L${pts[0][0].toFixed(1)} ${h} Z`;
  const quiet = values.every((v) => v === 0);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className={className} preserveAspectRatio="none">
      {!quiet && <path d={area} fill="currentColor" opacity="0.18" />}
      <path d={line} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" opacity={quiet ? 0.35 : 0.95} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
