/** Bulk discount on a purchase: the biggest tier reached by the quantity. Deterministic. */
export function bulkDiscount(subtotalCents: number, quantity: number, tiers: { minQty: number; percent: number }[]): { percent: number; cents: number } {
  const tier = tiers.filter((t) => quantity >= t.minQty && t.percent > 0 && t.percent <= 50).sort((a, b) => b.percent - a.percent)[0];
  if (!tier) return { percent: 0, cents: 0 };
  return { percent: tier.percent, cents: Math.round((subtotalCents * tier.percent) / 100) };
}
