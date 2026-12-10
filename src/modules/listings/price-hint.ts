/**
 * "Similar items nearby" price range for the quick listing screen. Deterministic (published
 * listings in the same category); the AI's suggestion, when there is one, is shown separately.
 */
export interface PriceRange { low: number; high: number; count: number }

/** Middle half of the prices (25th to 75th percentile), in cents; null with fewer than 3. */
export function priceRange(cents: number[]): PriceRange | null {
  const v = cents.filter((c) => Number.isFinite(c) && c > 0).sort((a, b) => a - b);
  if (v.length < 3) return null;
  const at = (p: number) => {
    const i = (v.length - 1) * p;
    const lo = Math.floor(i);
    return Math.round(v[lo] + (v[Math.ceil(i)] - v[lo]) * (i - lo));
  };
  const round = (c: number) => Math.max(100, Math.round(c / 100) * 100);
  return { low: round(at(0.25)), high: round(at(0.75)), count: v.length };
}
