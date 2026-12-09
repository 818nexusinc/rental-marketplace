/**
 * Every store gets its own buoy colours, picked from its handle, the way each lobster fisher
 * paints their buoys so anyone can tell whose is whose. Decorative.
 */
const PAINTS = ["var(--color-rent)", "var(--color-buy)", "var(--color-give)", "var(--color-kelp)", "var(--color-ink)", "#e5468f"];

export function storeColours(handle: string): [string, string, string] {
  let h = 0;
  for (const ch of handle) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const a = h % PAINTS.length;
  const b = (a + 1 + ((h >>> 3) % (PAINTS.length - 1))) % PAINTS.length;
  let c = (b + 1 + ((h >>> 7) % (PAINTS.length - 1))) % PAINTS.length;
  if (c === a) c = (c + 1) % PAINTS.length;
  return [PAINTS[a], PAINTS[b], PAINTS[c]];
}

export function StoreBuoy({ handle, className = "h-24 w-16" }: { handle: string; className?: string }) {
  const [body, band1, band2] = storeColours(handle);
  return (
    <svg viewBox="0 0 40 60" className={className} aria-hidden="true">
      <rect x="17" y="0" width="6" height="10" rx="2" fill="var(--color-ink)" />
      <rect x="4" y="7" width="32" height="48" rx="16" fill={body} stroke="var(--color-ink)" strokeWidth="2.5" />
      <rect x="5.3" y="22" width="29.4" height="7" fill={band1} />
      <rect x="5.3" y="29" width="29.4" height="7" fill={band2} />
      <ellipse cx="14" cy="16" rx="3" ry="5" fill="#fff" opacity=".45" />
    </svg>
  );
}

/** The store's colours as three bands, for banners. */
export function StoreBands({ handle, className = "" }: { handle: string; className?: string }) {
  const c = storeColours(handle);
  return (
    <div className={`flex ${className}`} aria-hidden="true">
      {c.map((col, i) => <span key={i} className="flex-1 origin-left animate-tide" style={{ background: col, animationDelay: `${i * 120}ms` }} />)}
    </div>
  );
}
