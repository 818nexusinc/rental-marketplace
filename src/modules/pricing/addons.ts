/** Prices chosen add-ons from the store's list (never from the browser). Deterministic. */
export interface AddonPrice { id: string; name: string; price_cents: number; per_day: boolean; max_quantity: number }
export interface PricedAddon { id: string; name: string; quantity: number; cents: number }

export function priceAddons(available: AddonPrice[], chosen: { id: string; qty: number }[], rentalDays: number): { lines: PricedAddon[]; cents: number } | { error: "invalid_addons" } {
  const byId = new Map(available.map((a) => [a.id, a]));
  const lines: PricedAddon[] = [];
  for (const c of chosen) {
    const a = byId.get(c.id);
    if (!a || !Number.isInteger(c.qty) || c.qty < 1 || c.qty > a.max_quantity) return { error: "invalid_addons" };
    lines.push({ id: a.id, name: a.name, quantity: c.qty, cents: a.price_cents * c.qty * (a.per_day ? Math.max(1, rentalDays) : 1) });
  }
  return { lines, cents: lines.reduce((s, l) => s + l.cents, 0) };
}
