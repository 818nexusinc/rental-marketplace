/**
 * Platform commission, decided by the founder on 2026-12-09: 10% of the rental subtotal, taken
 * from the vendor's payout. Customers pay the listed price (no customer fee).
 */
export const COMMISSION_BPS = 1000;
export const CUSTOMER_FEE_BPS = 0;

/** Basis points of an amount in cents, rounded half up to a whole cent. */
export function bpsOf(amountCents: number, bps: number): number {
  return Math.floor((amountCents * bps + 5000) / 10000);
}

export function orderSplit(subtotalCents: number) {
  const commissionCents = bpsOf(subtotalCents, COMMISSION_BPS);
  const customerFeeCents = bpsOf(subtotalCents, CUSTOMER_FEE_BPS);
  return {
    commissionCents,
    customerFeeCents,
    chargeCents: subtotalCents + customerFeeCents,
    vendorPayoutCents: subtotalCents - commissionCents,
  };
}
