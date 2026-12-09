/** The logo mark: two calm waves on a blue tile. Decorative; pair it with the name. */
export function BrandMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="8" fill="var(--color-rent)" />
      <path d="M8 20.5c2.3-2 4.7-2 7 0s4.7 2 7 0M8 13.5c2.3-2 4.7-2 7 0s4.7 2 7 0" fill="none" stroke="#fff" strokeWidth="2.1" strokeLinecap="round" />
    </svg>
  );
}
