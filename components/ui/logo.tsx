/** Wallet-inspired Aturan mark. */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect x="1" y="1" width="30" height="30" rx="8" fill="#121821" stroke="#243040" />
      <path d="M8 11.5c0-1.4 1.1-2.5 2.5-2.5H22a2 2 0 0 1 2 2v1H10.5" fill="none" stroke="#34d399" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="8" y="12" width="16" height="11" rx="2.5" fill="none" stroke="#e8edf3" strokeWidth="1.8" />
      <circle cx="20" cy="17.5" r="1.4" fill="#34d399" />
    </svg>
  );
}

export function Logo({ tagline = false }: { tagline?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <LogoMark size={36} />
      <div className="leading-tight">
        <div className="text-lg font-semibold tracking-tight text-text">Aturan</div>
        {tagline && <div className="text-xs text-muted">Your Money. Your Rules.</div>}
      </div>
    </div>
  );
}
