/** The logo mark: a lobster buoy painted in the four brand bands. Decorative; pair it with text. */
export function BuoyMark({ className = "h-9 w-auto" }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 40" className={className} aria-hidden="true" focusable="false">
      <rect x="11" y="0" width="6" height="7" rx="2" fill="var(--color-ink)" />
      <rect x="2" y="4" width="24" height="34" rx="12" fill="var(--color-rent)" stroke="var(--color-ink)" strokeWidth="2" />
      <rect x="3" y="14" width="22" height="7" fill="var(--color-buy)" />
      <rect x="3" y="21" width="22" height="7" fill="var(--color-give)" />
    </svg>
  );
}

/** Four colour bands that roll in like the tide. Decorative. */
export function BuoyBands({ className = "" }: { className?: string }) {
  return (
    <div className={`buoy-bands ${className}`} aria-hidden="true">
      <span />
      <span />
      <span />
      <span />
    </div>
  );
}
