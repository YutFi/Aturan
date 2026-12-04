/**
 * The Aturan mark: a friendly lowercase "a" whose full stop is a gold coin ("a." = money is the last
 * word). Violet-to-magenta tile. The coin carries the `logo-coin` class so it can bob when animated.
 * Drawn on a 512 grid, scaled into the 64-unit viewBox (tile 2..62), same geometry as public/icons.
 */
export function LogoMark({ size = 32, animated = false }: { size?: number; animated?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false" className={animated ? "logo-animated" : undefined}>
      <defs>
        <linearGradient id="aturan-tile" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8b5cf6" />
          <stop offset="1" stopColor="#d946ef" />
        </linearGradient>
        <linearGradient id="aturan-shine" x1="0" y1="0" x2="0" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" stopOpacity="0.24" />
          <stop offset="0.55" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="aturan-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff3b0" />
          <stop offset="0.5" stopColor="#fbbf24" />
          <stop offset="1" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="13.5" fill="url(#aturan-tile)" />
      <rect x="2" y="2" width="60" height="60" rx="13.5" fill="url(#aturan-shine)" />
      <g transform="translate(2 2) scale(0.1171875) translate(-34 4)">
        <circle cx="228" cy="268" r="92" fill="none" stroke="#fff" strokeWidth="58" />
        <rect x="291" y="143" width="58" height="238" rx="29" fill="#fff" />
      </g>
      <g className="logo-coin">
        <g transform="translate(2 2) scale(0.1171875) translate(-34 4)">
          <circle cx="410" cy="352" r="48" fill="url(#aturan-gold)" />
          <circle cx="410" cy="352" r="31" fill="none" stroke="#b45309" strokeOpacity="0.45" strokeWidth="7" />
        </g>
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
