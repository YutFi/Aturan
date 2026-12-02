/**
 * The Aturan mark: an "A" whose crossbar is a ledger line (the "rule" in Aturan, which means "rules"),
 * with a coin resting on its peak. Violet-to-magenta tile, so it reads as a modern money app.
 */
export function LogoMark({ size = 32, animated = false }: { size?: number; animated?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false" className={animated ? "logo-animated" : undefined}>
      <defs>
        <linearGradient id="aturan-tile" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#8b5cf6" />
          <stop offset="1" stopColor="#c026d3" />
        </linearGradient>
        <linearGradient id="aturan-shine" x1="0" y1="0" x2="0" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="17" fill="url(#aturan-tile)" />
      <rect x="2" y="2" width="60" height="60" rx="17" fill="url(#aturan-shine)" />
      <path d="M17 49 L32 21 L47 49" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <path className="logo-rule" d="M22.5 40 H41.5" fill="none" stroke="#fde68a" strokeWidth="4.5" strokeLinecap="round" />
      <circle className="logo-coin" cx="32" cy="14.5" r="6.2" fill="#fde68a" />
      <circle cx="32" cy="14.5" r="3.2" fill="none" stroke="#c026d3" strokeWidth="1.6" opacity="0.7" />
    </svg>
  );
}

/** The word "Aturan" in the brand gradient. Use for the app name wherever it is shown large. */
export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`wordmark ${className}`}>Aturan</span>;
}

export function Logo({ tagline = false }: { tagline?: boolean }) {
  return (
    <div className="flex items-center gap-3.5">
      <LogoMark size={48} animated />
      <div className="leading-none">
        <Wordmark className="text-4xl" />
        {tagline && <div className="mt-1.5 text-sm text-muted">Your Money. Your Rules.</div>}
      </div>
    </div>
  );
}
