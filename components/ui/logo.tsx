/**
 * The Aturan mark: a receipt (the expense) carrying the "A" of Aturan, with the A's crossbar drawn
 * as a ledger line and a gold coin resting on the corner. Violet-to-magenta tile.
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
          <stop offset="0" stopColor="#fff" stopOpacity="0.26" />
          <stop offset="0.55" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="aturan-paper" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" />
          <stop offset="1" stopColor="#ece6ff" />
        </linearGradient>
        <linearGradient id="aturan-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff3b0" />
          <stop offset="1" stopColor="#fbbf24" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="17" fill="url(#aturan-tile)" />
      <rect x="2" y="2" width="60" height="60" rx="17" fill="url(#aturan-shine)" />
      <g transform="rotate(-6 32 32)">
        <path d="M16 9 H48 V54 L44 50.5 L40 54 L36 50.5 L32 54 L28 50.5 L24 54 L20 50.5 L16 54 Z" fill="url(#aturan-paper)" />
        <path d="M23 33 L32 15.5 L41 33" fill="none" stroke="#7c3aed" strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" />
        <path className="logo-rule" d="M27 28.2 H37" fill="none" stroke="#c026d3" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M22 39.5 H42 M22 45 H34" fill="none" stroke="#b9a7f5" strokeWidth="2.6" strokeLinecap="round" />
      </g>
      <g className="logo-coin">
        <circle cx="46.5" cy="46.5" r="8.5" fill="url(#aturan-gold)" />
        <circle cx="46.5" cy="46.5" r="5.4" fill="none" stroke="#b45309" strokeOpacity="0.5" strokeWidth="1.5" />
      </g>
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
